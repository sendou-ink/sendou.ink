/**
 * JSON that reads back with its Temporal objects, which `JSON.stringify` alone turns into plain strings. For where both
 * ends are ours and Solid's serializer isn't used: live events and web storage. What holds no Temporal object is the
 * same JSON as ever. Not for the public API or JSON columns, whose times stay numbers.
 */
import { isTemporal, type TemporalObject } from "./deep-equal.ts";

const TAG = "$temporal";

/** `[type, ISO string]`, e.g. `["Instant", "2027-01-01T00:00:00Z"]` */
type TaggedValue = { [TAG]: [type: TemporalType, value: string] };

type TemporalType = Exclude<keyof typeof Temporal, "Now">;

export function stringifyWithTemporal(value: unknown): string {
	return JSON.stringify(replaceTemporal(value, tagged));
}

/** Throws for malformed JSON, a malformed Temporal value included. */
export function parseWithTemporal(json: string): unknown {
	// a reviver makes `JSON.parse` several times slower
	if (!json.includes(TAG)) return JSON.parse(json);

	return JSON.parse(json, (_key, value) =>
		isTagged(value) ? Temporal[value[TAG][0]].from(value[TAG][1]) : value,
	);
}

/** What to give `JSON.stringify` for it to write Temporal objects another way, cheaper than a replacer. */
export function replaceTemporal(
	value: unknown,
	replacement: (temporal: TemporalObject) => unknown,
): unknown {
	return containsTemporal(value) ? replaced(value, replacement) : value;
}

function containsTemporal(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	if (Array.isArray(value)) return value.some(containsTemporal);
	if (isTemporal(value)) return true;

	for (const key of Object.keys(value)) {
		if (containsTemporal((value as Record<string, unknown>)[key])) return true;
	}
	return false;
}

function replaced(
	value: unknown,
	replacement: (temporal: TemporalObject) => unknown,
): unknown {
	if (typeof value !== "object" || value === null) return value;
	if (Array.isArray(value)) {
		return value.map((item) => replaced(item, replacement));
	}
	if (isTemporal(value)) return replacement(value);
	if ("toJSON" in value) return value;

	const copy: Record<string, unknown> = {};
	for (const key of Object.keys(value)) {
		copy[key] = replaced((value as Record<string, unknown>)[key], replacement);
	}
	return copy;
}

function tagged(temporal: TemporalObject): TaggedValue {
	const type = temporal[Symbol.toStringTag].slice("Temporal.".length);

	return { [TAG]: [type as TemporalType, String(temporal)] };
}

function isTagged(value: unknown): value is TaggedValue {
	return typeof value === "object" && value !== null && TAG in value;
}
