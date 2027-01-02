/** Conversion between `Temporal.Instant` and the integer seconds the database stores. */
import { isPlainObject } from "remeda";
import { isTemporal, type TemporalObject } from "../utils/deep-equal.ts";
import { replaceTemporal } from "../utils/temporal-json.ts";
import type { TimestampShape } from "./timestamp-columns";

/** Rounded down to the second. */
export function instantToSeconds(instant: Temporal.Instant) {
	return Math.floor(instant.epochMilliseconds / 1000);
}

/** What a query parameter is bound as. An object or array is the value of a JSON column. */
export function toSqlValue(parameter: unknown): unknown {
	if (
		typeof parameter !== "object" ||
		parameter === null ||
		ArrayBuffer.isView(parameter)
	) {
		return parameter;
	}
	if (isTemporal(parameter)) return temporalToSeconds(parameter);
	if (Array.isArray(parameter) || isPlainObject(parameter)) {
		return JSON.stringify(replaceTemporal(parameter, temporalToSeconds));
	}

	// `node:sqlite` takes a first parameter that is an object for named ones and binds nothing
	throw new TypeError(
		`A ${parameter.constructor.name} can't be a query parameter`,
	);
}

/** Turns the seconds at the places the shape names into Instants, in place for a JSON document. */
export function readInstants(value: unknown, shape: TimestampShape): unknown {
	if (shape === true) {
		return typeof value === "number"
			? Temporal.Instant.fromEpochMilliseconds(value * 1000)
			: value;
	}

	if (isItemShape(shape)) {
		if (!Array.isArray(value)) return value;

		for (let i = 0; i < value.length; i++) {
			value[i] = readInstants(value[i], shape[0]);
		}
		return value;
	}

	if (typeof value !== "object" || value === null) return value;

	const fields = value as Record<string, unknown>;
	for (const field of Object.keys(shape)) {
		if (fields[field] !== undefined) {
			fields[field] = readInstants(fields[field], shape[field]);
		}
	}
	return value;
}

function temporalToSeconds(temporal: TemporalObject) {
	if (temporal instanceof Temporal.Instant) return instantToSeconds(temporal);

	throw new TypeError(
		`A ${temporal[Symbol.toStringTag]} can't be written to the database, only a Temporal.Instant`,
	);
}

function isItemShape(
	shape: Exclude<TimestampShape, true>,
): shape is readonly [TimestampShape] {
	return Array.isArray(shape);
}
