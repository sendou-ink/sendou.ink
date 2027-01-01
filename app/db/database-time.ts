/** Conversion between `Temporal.Instant` and the integer seconds the database stores. */
import { containsTemporal } from "../utils/temporal-json.ts";
import type { TimestampShape } from "./timestamp-columns";

/** Rounded down to the second. */
export function instantToSeconds(instant: Temporal.Instant) {
	return Math.floor(instant.epochMilliseconds / 1000);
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

/** `JSON.stringify` with Instants as seconds, where it alone writes ISO strings. */
export function stringifyWithSeconds(value: object): string {
	// a replacer makes `JSON.stringify` several times slower
	if (!containsTemporal(value)) return JSON.stringify(value);

	return JSON.stringify(value, function (this: unknown, key, jsonValue) {
		// `jsonValue` has been through `toJSON` already
		const original = (this as Record<string, unknown>)[key];

		return original instanceof Temporal.Instant
			? instantToSeconds(original)
			: jsonValue;
	});
}

function isItemShape(
	shape: Exclude<TimestampShape, true>,
): shape is readonly [TimestampShape] {
	return Array.isArray(shape);
}
