/**
 * JSON that reads back with its Temporal objects, which `JSON.stringify` alone turns into plain strings. For where both
 * ends are ours and Solid's serializer isn't used: live events and web storage. What holds no Temporal object is the
 * same JSON as ever. Not for the public API or JSON columns, whose times stay numbers.
 */

const TAG = "$temporal";

/** `[type, ISO string]`, e.g. `["Instant", "2027-01-01T00:00:00Z"]` */
type TaggedValue = { [TAG]: [type: TemporalType, value: string] };

type TemporalType = Exclude<keyof typeof Temporal, "Now">;

export function stringifyWithTemporal(value: unknown): string {
	return JSON.stringify(value, function (this: unknown, key, jsonValue) {
		// `jsonValue` has been through `toJSON` already
		const type = temporalType((this as Record<string, unknown>)[key]);

		return type ? { [TAG]: [type, jsonValue] } : jsonValue;
	});
}

/** Throws for malformed JSON, a malformed Temporal value included. */
export function parseWithTemporal(json: string): unknown {
	return JSON.parse(json, (_key, value) =>
		isTagged(value) ? Temporal[value[TAG][0]].from(value[TAG][1]) : value,
	);
}

function temporalType(value: unknown) {
	if (typeof value !== "object" || value === null) return null;

	return (
		Object.prototype.toString
			.call(value)
			.match(/^\[object Temporal\.(\w+)\]$/)?.[1] ?? null
	);
}

function isTagged(value: unknown): value is TaggedValue {
	return typeof value === "object" && value !== null && TAG in value;
}
