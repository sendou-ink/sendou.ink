/**
 * Loader data embedded in the document as JSON, which is what React Router's patched document data and
 * the client's own loader reads carry (undefined fields dropped, dates as strings). The hydration
 * serializer would otherwise walk the whole value and write it as its own script format, several times
 * the cost of one `JSON.stringify`. The server render itself keeps the loader's value, as React's does.
 */

const JS_STRING_ESCAPES: Record<string, string> = {
	"<": "\\u003C",
	"\u2028": "\\u2028",
	"\u2029": "\\u2029",
};

const embeddedAsJson = new WeakSet<object>();

/** Marks a loader's value to be embedded in the document as JSON when the render serializes it for hydration. */
export function embedAsJson<T>(value: T): T {
	if (typeof value === "object" && value !== null) embeddedAsJson.add(value);

	return value;
}

/** Hydration serializer plugin writing the values {@link embedAsJson} marked as JSON literals. */
export const documentJsonPlugin = {
	tag: "sendou/document-json",
	test: (value: unknown) =>
		typeof value === "object" && value !== null && embeddedAsJson.has(value),
	parse: {
		sync: (value: unknown) => ({ json: jsonLiteral(value) }),
		async: async (value: unknown) => ({ json: jsonLiteral(value) }),
		stream: (value: unknown) => ({ json: jsonLiteral(value) }),
	},
	serialize: (info: { json: string }) => info.json,
	deserialize: () => {
		throw new Error("document JSON is only written for the browser to run");
	},
};

/** JSON is a JS expression; `<` escaped so it can't close the script, the line separators for older parsers. */
function jsonLiteral(value: unknown) {
	return `(${JSON.stringify(value).replace(/[<\u2028\u2029]/g, (char) => JS_STRING_ESCAPES[char])})`;
}
