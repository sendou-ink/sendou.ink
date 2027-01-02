import { isPlainObject } from "remeda";

/** The value without its `undefined` fields, nested ones included. Anything but plain objects and arrays is left as is. */
export function withoutUndefined<T>(value: T): T {
	if (Array.isArray(value)) return value.map(withoutUndefined) as T;
	if (!isPlainObject(value)) return value;

	return Object.fromEntries(
		Object.entries(value)
			.filter(([, field]) => field !== undefined)
			.map(([key, field]) => [key, withoutUndefined(field)]),
	) as T;
}
