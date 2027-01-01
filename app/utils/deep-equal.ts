/**
 * Remeda's `isDeepEqual` for values that can hold Temporal objects or files, which have no properties of their
 * own to compare: it says any two instants (or any two files) are equal.
 */
export function isDeepEqual<T>(data: T, other: T): boolean {
	if (data === other || Object.is(data, other)) return true;
	if (!isObject(data) || !isObject(other)) return false;

	if (Array.isArray(data)) {
		return (
			Array.isArray(other) &&
			data.length === other.length &&
			data.every((item, i) => isDeepEqual(item, other[i]))
		);
	}

	const prototype = Object.getPrototypeOf(data);
	const otherPrototype = Object.getPrototypeOf(other);
	if (isPlainPrototype(prototype)) {
		return isPlainPrototype(otherPrototype) && hasEqualProperties(data, other);
	}
	if (prototype !== otherPrototype) return false;

	if (data instanceof Map) return isEqualMap(data, other as typeof data);
	if (data instanceof Set) return isEqualSet(data, other as typeof data);
	if (data instanceof Date) {
		return data.getTime() === (other as typeof data).getTime();
	}
	if (data instanceof RegExp) return String(data) === String(other);
	// contents can only be read asynchronously, so only the very same file is equal
	if (data instanceof Blob) return false;
	if (isTemporal(data)) return isEqualTemporal(data, other as typeof data);

	return hasEqualProperties(data, other);
}

type ComparableTemporal =
	| { equals: (other: unknown) => boolean }
	| Temporal.Duration;

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isPlainPrototype(prototype: unknown) {
	return prototype === Object.prototype || prototype === null;
}

function hasEqualProperties(
	data: Record<string, unknown>,
	other: Record<string, unknown>,
) {
	const keys = Object.keys(data);

	return (
		keys.length === Object.keys(other).length &&
		keys.every(
			(key) => Object.hasOwn(other, key) && isDeepEqual(data[key], other[key]),
		)
	);
}

function isEqualMap(data: Map<unknown, unknown>, other: Map<unknown, unknown>) {
	return (
		data.size === other.size &&
		[...data].every(
			([key, value]) => other.has(key) && isDeepEqual(value, other.get(key)),
		)
	);
}

function isEqualSet(data: Set<unknown>, other: Set<unknown>) {
	if (data.size !== other.size) return false;

	const unmatched = [...other];
	for (const item of data) {
		const matchIndex = unmatched.findIndex((candidate) =>
			isDeepEqual(item, candidate),
		);
		if (matchIndex === -1) return false;
		unmatched.splice(matchIndex, 1);
	}

	return true;
}

function isTemporal(value: object): value is ComparableTemporal {
	return Object.prototype.toString.call(value).startsWith("[object Temporal.");
}

function isEqualTemporal(data: ComparableTemporal, other: ComparableTemporal) {
	// the only type without `equals`
	if (!("equals" in data)) return String(data) === String(other);

	return data.equals(other);
}
