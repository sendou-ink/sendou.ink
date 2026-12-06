/**
 * The `<trophy />` macro of tournament descriptions: organizers write it where the
 * tournament's trophy prize should be shown. A macro inside inline code or a code block
 * is left as text.
 */

const CODE_OR_MACRO_REGEX = /(`+)[\s\S]*?\1|<trophy\s*\/?>(?:\s*<\/trophy>)?/gi;

/** Whether the description shows the trophy anywhere, i.e. whether its model needs to be loaded. */
export function isUsedIn(description: string) {
	return Array.from(description.matchAll(CODE_OR_MACRO_REGEX)).some(
		(match) => !match[1],
	);
}

/**
 * Puts every macro of the description into a block of its own, so the trophy never ends up
 * inside a paragraph (where its block level markup would be invalid HTML).
 */
export function asBlocks(description: string) {
	return description.replace(CODE_OR_MACRO_REGEX, (match, codeFence) =>
		codeFence ? match : "\n\n<trophy />\n\n",
	);
}
