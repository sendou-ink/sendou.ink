/**
 * What queries answer with is kept plain JSON, which travels as such: to the browser as `application/json`, in the
 * document as one JSON literal. A single `undefined` anywhere in an answer would have Solid write all of it with its
 * own serializer instead, about twice the bytes and several times the CPU on both ends. A field that is `undefined`
 * is left out, which reads the same. An answer JSON can't hold (a `Date`, a `Map`, a promise) is left as it is.
 */

const NOT_PLAIN = Symbol("not plain JSON");

const JS_LITERAL_ESCAPES: Record<string, string> = {
	"<": "\\u003C",
	"\u2028": "\\u2028",
	"\u2029": "\\u2029",
};

const plainAnswers = new WeakSet<object>();

/** The value without its `undefined` fields, itself when it has none. Never writes to the value, which may be cached. */
export function plainJson<T>(value: T): T {
	if (typeof value !== "object" || value === null) return value;

	const plain = withoutUndefined(value, 0);
	if (plain === NOT_PLAIN) return value;

	plainAnswers.add(plain as object);

	return plain as T;
}

/** Hydration serializer plugin writing the answers {@link plainJson} returned as JSON literals. */
export const plainJsonHydrationPlugin = {
	tag: "sendou/plain-json",
	test: (value: unknown) =>
		typeof value === "object" && value !== null && plainAnswers.has(value),
	parse: {
		sync: jsonNode,
		async: async (value: unknown) => jsonNode(value),
		stream: jsonNode,
	},
	serialize: (node: { json: string }) => node.json,
	deserialize: () => {
		throw new Error("The document's JSON is only read by the browser");
	},
};

function jsonNode(value: unknown) {
	return { json: jsLiteral(value) };
}

/** JSON is a JS expression once `<` can't close the script it is in. */
function jsLiteral(value: unknown) {
	const json = JSON.stringify(value).replace(
		/[<\u2028\u2029]/g,
		(character) => JS_LITERAL_ESCAPES[character],
	);

	return `(${json})`;
}

/** Deeper than any answer: a cyclic one ends up here too. */
const MAX_DEPTH = 100;

function withoutUndefined(value: unknown, depth: number): unknown {
	switch (typeof value) {
		case "string":
		case "boolean":
		case "undefined":
			return value;
		case "number":
			return Number.isFinite(value) && !Object.is(value, -0)
				? value
				: NOT_PLAIN;
		case "object":
			break;
		default:
			return NOT_PLAIN;
	}
	if (value === null) return value;
	if (depth > MAX_DEPTH) return NOT_PLAIN;

	return Array.isArray(value)
		? plainArray(value, depth)
		: plainObject(value, depth);
}

function plainArray(array: unknown[], depth: number) {
	let copy: unknown[] | null = null;
	for (let i = 0; i < array.length; i++) {
		const item = array[i];
		const plain = withoutUndefined(item, depth + 1);
		// JSON would make it a `null`
		if (plain === NOT_PLAIN || plain === undefined) return NOT_PLAIN;
		if (plain === item) continue;

		copy ??= array.slice();
		copy[i] = plain;
	}

	return copy ?? array;
}

function plainObject(object: object, depth: number) {
	const prototype = Object.getPrototypeOf(object);
	if (prototype !== Object.prototype && prototype !== null) return NOT_PLAIN;

	const keys = Object.keys(object);
	const values = new Array<unknown>(keys.length);
	let isChanged = false;
	for (let i = 0; i < keys.length; i++) {
		// as a JS literal it would set the prototype
		if (keys[i] === "__proto__") return NOT_PLAIN;

		const field = (object as Record<string, unknown>)[keys[i]];
		const plain = withoutUndefined(field, depth + 1);
		if (plain === NOT_PLAIN) return NOT_PLAIN;
		if (plain === undefined || plain !== field) isChanged = true;
		values[i] = plain;
	}
	if (!isChanged) return object;

	const copy: Record<string, unknown> = {};
	for (let i = 0; i < keys.length; i++) {
		if (values[i] !== undefined) copy[keys[i]] = values[i];
	}

	return copy;
}
