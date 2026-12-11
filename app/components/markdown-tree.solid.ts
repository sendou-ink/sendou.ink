/**
 * User markdown as a tree of allowlisted elements: markdown-to-jsx's AST rendered the way its React
 * compiler renders it, each element passed through `MarkdownHtml.sanitizeElement` (so an element outside
 * the allowlist is unwrapped to its children). Attribute names are HTML names, ready to spread on an element.
 */

import { decodeEntity } from "markdown-to-jsx/entities";
import {
	type MarkdownToJSX,
	parser,
	RuleType,
	sanitizer,
	slugify,
} from "markdown-to-jsx/html";
import * as MarkdownHtml from "~/utils/markdown-html";

// note: markdown-to-jsx also handles these, this is just to prevent them from appearing as plain text
const DANGEROUS_HTML_TAGS_REGEX =
	/<(style|link|head|iframe|script|title|textarea|xmp|noembed|noframes|plaintext)[\s\S]*?<\/\1>|<(style|link|head|iframe|script|title|textarea|xmp|noembed|noframes|plaintext)[^>]*\/>/gi;

const CSS_URL_REGEX = /url\s*\([^)]*\)/gi;

/** markdown-to-jsx renders input without these as inline (no paragraph around it) */
const SHOULD_RENDER_AS_BLOCK_REGEX =
	/(\n|^[-*]\s|^#|^ {2,}|^-{2,}|^>\s|^<(div|p|h[1-6]|ul|ol|li|blockquote|pre|table|thead|tbody|tr|td|th|dl|dt|dd|hr|address|article|aside|details|dialog|figure|figcaption|footer|form|header|main|menu|nav|section|summary|textarea|fieldset|legend|center|dir|hgroup|marquee|search|output|template)\b)/i;

/** Starts a paragraph whatever the text after it, see `parseInline` */
const INLINE_PREFIX = "\uE000 ";

/** markdown-to-jsx's tagfilter: these render as their source text */
const FILTERED_TAGS = new Set([
	"title",
	"textarea",
	"style",
	"xmp",
	"iframe",
	"noembed",
	"noframes",
	"script",
	"plaintext",
]);

/** markdown-to-jsx renders these HTML tags without children */
const VOID_TAGS = new Set([
	"area",
	"base",
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"link",
	"meta",
	"param",
	"source",
	"track",
	"wbr",
	"circle",
	"ellipse",
	"line",
	"path",
	"polygon",
	"polyline",
	"rect",
	"use",
	"stop",
	"animate",
	"set",
]);

/** Allowlisted attributes React renders for `true` (it drops every other boolean value), the first two in any case */
const BOOLEAN_ATTRIBUTES = new Set(["autoplay", "readonly"]);
const LOWER_CASE_BOOLEAN_ATTRIBUTES = new Set([
	"open",
	"disabled",
	"checked",
	"reversed",
	"controls",
	"loop",
	"muted",
]);

const TAGFILTER_REGEX =
	/<(\/?)(title|textarea|style|xmp|iframe|noembed|noframes|script|plaintext)(\s|>|\/)/gi;

/** an opening tag whose content markdown-to-jsx keeps as raw text */
const RAW_TEXT_TAG_REGEX = /<(?:pre|style|script|textarea)(?![a-z0-9_])/i;

const ENTITY_REGEX = /&([a-zA-Z0-9]+|#[0-9]{1,7}|#x[0-9a-fA-F]{1,6});/gi;

/** SVG element names the allowlist has, by their lower-cased name: HTML parsing restores their case inside an `<svg>` */
const SVG_TAG_NAMES = new Map(
	["linearGradient", "radialGradient", "animateTransform"].map((name) => [
		name.toLowerCase(),
		name,
	]),
);

/**
 * The raw-source fields of markdown-to-jsx's HTML nodes (`_verbatim`, `_rawOuter`…) its React compiler
 * renders from. The published bundle shortens their names, so they are found by parsing probes.
 */
const HTML_NODE_FIELDS = htmlNodeFields();

type MarkdownComponent = (props: any) => any;

/** Tags rendered by a component of the caller, e.g. a macro. */
export type MarkdownOverrides = Record<
	string,
	| MarkdownComponent
	| { component: MarkdownComponent; props?: Record<string, unknown> }
>;

export type MarkdownTreeNode = string | MarkdownTreeElement;

export interface MarkdownTreeElement {
	/** an allowlisted tag or a component from the overrides */
	tag: string | MarkdownComponent;
	attrs: Record<string, unknown>;
	children: MarkdownTreeNode[];
}

/**
 * Parses user markdown into a tree of allowlisted elements and text.
 *
 * @example
 * MarkdownTree.build("**hi** <object>x</object>")
 * // -> [{ tag: "strong", attrs: {}, children: ["hi"] }, " x"]
 */
export function build(
	markdown: string,
	overrides?: MarkdownOverrides,
): MarkdownTreeNode[] {
	const sanitized = markdown
		.replace(DANGEROUS_HTML_TAGS_REGEX, "")
		.replace(/style\s*=\s*("[^"]*"|'[^']*')/gi, (_match, value: string) => {
			const withoutUrls = value.replace(CSS_URL_REGEX, "");
			return `style=${withoutUrls}`;
		})
		.replace(/ +$/gm, "");

	try {
		return compile(sanitized, overrides ?? {}, false);
	} catch {
		// markdown-to-jsx can overflow the stack on malformed html e.g. `<div a's>x</div>\nhi`
		return compile(sanitized, overrides ?? {}, true);
	}
}

function compile(
	input: string,
	overrides: MarkdownOverrides,
	disableParsingRawHTML: boolean,
): MarkdownTreeNode[] {
	const renderer = new Renderer(overrides);
	if (!SHOULD_RENDER_AS_BLOCK_REGEX.test(input)) {
		return renderer.renderAll(parseInline(input, { disableParsingRawHTML }));
	}

	const ast = parser(input.replace(/^\n+/, ""), { disableParsingRawHTML });
	const result = renderer.renderAll(ast);

	const refs = ast[0]?.type === RuleType.refCollection ? ast[0].refs : {};
	const footnotes = Object.entries(refs).filter(([identifier]) =>
		identifier.startsWith("^"),
	);
	if (footnotes.length > 0) {
		result.push(
			...renderer.h(
				"footer",
				{},
				footnotes.flatMap(([identifier, { target }]) => {
					const withoutCaret = identifier.slice(1);
					return renderer.h("div", { id: slugify(withoutCaret) }, [
						`${withoutCaret}: `,
						...renderer.renderAll(parseInline(target)),
					]);
				}),
			),
		);
	}

	return result;
}

/**
 * The React compiler parses input without block syntax as inline content, the exported parser only parses
 * blocks: a prefix keeps the input from starting a block (`1. x`, `***`) and is cut from the paragraph it parses to.
 */
function parseInline(
	text: string,
	options?: { disableParsingRawHTML: boolean },
): MarkdownToJSX.ASTNode[] {
	const ast = parser(INLINE_PREFIX + text, options);
	const paragraph = ast.find((node) => node.type === RuleType.paragraph);
	const first = paragraph?.children[0];
	if (
		first?.type !== RuleType.text ||
		!first.text.startsWith(INLINE_PREFIX.trimEnd())
	) {
		return ast;
	}

	const rest = first.text.slice(INLINE_PREFIX.length);
	return [
		...(rest ? [{ ...first, text: rest }] : []),
		...paragraph!.children.slice(1),
	];
}

class Renderer {
	private readonly overrides: MarkdownOverrides;
	private insideSvg = false;

	constructor(overrides: MarkdownOverrides) {
		this.overrides = overrides;
	}

	renderAll(nodes: MarkdownToJSX.ASTNode[]): MarkdownTreeNode[] {
		const result: MarkdownTreeNode[] = [];
		for (const node of nodes) {
			for (const rendered of this.render(node)) {
				if (rendered === "") continue;
				const last = result.at(-1);
				if (typeof rendered === "string" && typeof last === "string") {
					result[result.length - 1] = last + rendered;
				} else {
					result.push(rendered);
				}
			}
		}
		return result;
	}

	/** An element after the overrides and the allowlist: an element outside the allowlist is replaced by its children. */
	h(
		tag: string,
		attrs: Record<string, unknown>,
		children: MarkdownTreeNode[] = [],
	): MarkdownTreeNode[] {
		const override = overrideOf(this.overrides, tag);
		if (override) {
			return [
				{
					tag: typeof override === "function" ? override : override.component,
					attrs: {
						...attrs,
						...(typeof override === "function" ? {} : override.props),
					},
					children,
				},
			];
		}

		const element = MarkdownHtml.sanitizeElement(tag, toReactNames(attrs));
		if (!element) return children;

		return [
			{
				tag: this.insideSvg
					? (SVG_TAG_NAMES.get(element.tag.toLowerCase()) ?? element.tag)
					: element.tag,
				attrs: toHtmlNames(element.props),
				children: element.isVoid ? [] : children,
			},
		];
	}

	private hHtml(
		tag: string,
		attrs: Record<string, unknown> | undefined,
		children?: () => MarkdownTreeNode[],
	): MarkdownTreeNode[] {
		const wasInsideSvg = this.insideSvg;
		if (tag.toLowerCase() === "svg") this.insideSvg = true;
		try {
			return this.h(tag, withoutHandlers(attrs), children?.());
		} finally {
			this.insideSvg = wasInsideSvg;
		}
	}

	/** An HTML block kept as source by the parser: its source is parsed again for the content, as markdown-to-jsx's React compiler does. */
	private renderVerbatim(
		node: MarkdownToJSX.HTMLNode,
		rawSource: string,
		isRawOuter: boolean,
	): MarkdownTreeNode[] {
		const tagLower = node.tag.toLowerCase();
		const children = node.children ?? [];
		const renderChildren = () => this.renderAll(children);

		if (tagLower === "pre") {
			const body = (isRawOuter ? node.text : rawField(node, "rawBody")) ?? "";
			// markup inside goes to `dangerouslySetInnerHTML` there, which the allowlist drops
			if (/<[a-z][^>]{0,100}>/i.test(body))
				return this.hHtml(node.tag, node.attrs);
			return this.hHtml(node.tag, node.attrs, () => [
				decodeEntities(applyTagFilterToText(body)),
			]);
		}

		TAGFILTER_REGEX.lastIndex = 0;
		if (
			children.length > 0 &&
			!new RegExp(`^<${node.tag}(\\s|>)`, "i").test(rawSource) &&
			TAGFILTER_REGEX.test(rawSource)
		) {
			return this.hHtml(node.tag, node.attrs, renderChildren);
		}
		if (RAW_TEXT_TAG_REGEX.test(rawSource)) {
			return this.hHtml(node.tag, node.attrs);
		}

		const cleanedText = normalizeReparseText(
			rawField(node, "reparseSource") || rawSource,
		);
		if (
			new RegExp(`^<${node.tag}(\\s[^>]*)?>(\\s*</${node.tag}>)?$`, "i").test(
				cleanedText,
			)
		) {
			return this.hHtml(
				node.tag,
				node.attrs,
				children.length > 0 ? renderChildren : undefined,
			);
		}

		const reparsed = parser(cleanedText, { tagfilter: true });
		stripVerbatim(reparsed);
		if (reparsedToItself(reparsed, cleanedText)) return [cleanedText];
		if (isRawOuter) {
			return children.length > 0
				? this.hHtml(node.tag, node.attrs, renderChildren)
				: this.renderAll(reparsed.flatMap(withoutVerbatimNoise));
		}

		const split = splitAtOwnClose(reparsed, tagLower);
		if (split && split.after.length > 0) {
			return [
				...this.hHtml(node.tag, node.attrs, () =>
					this.renderAll(split.before.flatMap(withoutVerbatimNoise)),
				),
				...this.renderAll(split.after.flatMap(withoutVerbatimNoise)),
			];
		}
		return this.hHtml(node.tag, node.attrs, () =>
			this.renderAll(reparsed.flatMap(withoutVerbatimNoise)),
		);
	}

	private render(node: MarkdownToJSX.ASTNode): MarkdownTreeNode[] {
		switch (node.type) {
			case RuleType.blockQuote: {
				if (!node.alert) {
					return this.h("blockquote", {}, this.renderAll(node.children));
				}
				return this.h(
					"blockquote",
					{ class: `markdown-alert-${slugify(node.alert.toLowerCase())}` },
					[node.alert, ...this.renderAll(node.children)],
				);
			}
			case RuleType.breakLine:
				return this.h("br", {});
			case RuleType.breakThematic:
				return this.h("hr", {});
			case RuleType.codeBlock:
				return this.h(
					"pre",
					{},
					this.h(
						"code",
						{
							...withoutHandlers(node.attrs as Record<string, unknown>),
							class: node.lang
								? `language-${decodeEntities(node.lang)} lang-${decodeEntities(node.lang)}`
								: "",
						},
						[node.text],
					),
				);
			case RuleType.codeInline:
				return this.h("code", {}, [node.text]);
			case RuleType.footnoteReference:
				return this.h(
					"a",
					{ href: sanitizer(node.target, "a", "href") || undefined },
					this.h("sup", {}, [node.text]),
				);
			case RuleType.gfmTask:
				return this.h("input", {
					readonly: true,
					type: "checkbox",
					checked: node.completed ? true : undefined,
				});
			case RuleType.heading:
				return this.h(
					`h${node.level}`,
					{ id: node.id?.trim() ? node.id : undefined },
					this.renderAll(node.children),
				);
			case RuleType.htmlBlock: {
				if (FILTERED_TAGS.has(node.tag.toLowerCase())) {
					return this.h(
						"span",
						{},
						node.children ? this.renderAll(node.children) : [],
					);
				}
				const rawOuter = rawField(node, "rawOuter");
				const rawSource =
					rawOuter ??
					(rawField(node, "isClosingTag")
						? (rawField(node, "rawBody") ?? "")
						: (rawField(node, "rawBody") ?? "") +
							(rawField(node, "rawClose") ?? ""));
				if (rawSource && rawField(node, "verbatim")) {
					return this.renderVerbatim(node, rawSource, rawOuter !== undefined);
				}
				if (VOID_TAGS.has(node.tag.toLowerCase().split(":").at(-1)!)) {
					return this.hHtml(node.tag, node.attrs);
				}
				return this.hHtml(node.tag, node.attrs, () =>
					node.children ? this.renderAll(node.children) : [],
				);
			}
			case RuleType.htmlSelfClosing:
				if (FILTERED_TAGS.has(node.tag.toLowerCase())) {
					return this.h("span", {});
				}
				return this.hHtml(node.tag, node.attrs);
			case RuleType.image:
				return this.h("img", {
					alt: node.alt ? node.alt : undefined,
					title: node.title || undefined,
					src:
						node.target === null
							? undefined
							: urlTarget(node.target, "img", "src"),
				});
			case RuleType.link:
				return this.h(
					"a",
					{
						href:
							node.target === null
								? undefined
								: (urlTarget(node.target, "a", "href") ?? undefined),
						title: node.title || undefined,
					},
					this.renderAll(node.children),
				);
			case RuleType.table: {
				const alignStyle = (index: number) => {
					const align = node.align[index];
					return align ? { "text-align": align } : undefined;
				};
				const header = this.h("thead", {}, [
					...this.h(
						"tr",
						{},
						node.header.flatMap((content, i) =>
							this.h("th", { style: alignStyle(i) }, this.renderAll(content)),
						),
					),
				]);
				const body =
					node.cells.length > 0
						? this.h(
								"tbody",
								{},
								node.cells.flatMap((row) =>
									this.h(
										"tr",
										{},
										row.flatMap((content, i) =>
											this.h(
												"td",
												{ style: alignStyle(i) },
												this.renderAll(content),
											),
										),
									),
								),
							)
						: [];
				return this.h("table", {}, [...header, ...body]);
			}
			case RuleType.text:
				return [node.text];
			case RuleType.textFormatted:
				return this.h(node.tag, {}, this.renderAll(node.children));
			case RuleType.orderedList:
			case RuleType.unorderedList:
				return this.h(
					node.type === RuleType.orderedList ? "ol" : "ul",
					{
						start: node.type === RuleType.orderedList ? node.start : undefined,
					},
					node.items.flatMap((item) => this.h("li", {}, this.renderAll(item))),
				);
			case RuleType.paragraph:
				return this.h("p", {}, this.renderAll(node.children));
			default:
				return [];
		}
	}
}

function overrideOf(overrides: MarkdownOverrides, tag: string) {
	if (Object.hasOwn(overrides, tag)) return overrides[tag];
	const lowerCased = tag.toLowerCase();
	if (Object.hasOwn(overrides, lowerCased)) return overrides[lowerCased];
	return undefined;
}

function withoutHandlers(attrs: Record<string, unknown> | undefined) {
	if (!attrs) return {};
	return Object.fromEntries(
		Object.entries(attrs).filter(
			([key, value]) => !(/^on/i.test(key) && typeof value !== "function"),
		),
	);
}

/** The allowlist knows `class` by its React name. */
function toReactNames(attrs: Record<string, unknown>) {
	const result: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(attrs)) {
		result[key.toLowerCase() === "class" ? "className" : key] = value;
	}
	return result;
}

function toHtmlNames(props: Record<string, unknown>) {
	const result: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(props)) {
		if (value === undefined || key === "key") continue;
		if (
			typeof value === "boolean" &&
			!(
				value &&
				(BOOLEAN_ATTRIBUTES.has(key.toLowerCase()) ||
					LOWER_CASE_BOOLEAN_ATTRIBUTES.has(key))
			)
		) {
			continue;
		}
		if (key === "className") {
			result.class = value;
		} else if (key === "referrerPolicy") {
			result.referrerpolicy = value;
		} else if (key.toLowerCase() === "style") {
			const style = styleObject(value);
			if (style) result.style = style;
		} else {
			result[key] = value;
		}
	}
	return result;
}

/** markdown-to-jsx parses `style` into camelCase properties, Solid takes CSS property names */
function styleObject(value: unknown) {
	if (!value || typeof value !== "object") return undefined;
	const result: Record<string, string> = {};
	for (const [property, propertyValue] of Object.entries(value)) {
		if (
			propertyValue === undefined ||
			propertyValue === null ||
			propertyValue === ""
		)
			continue;
		const name = property.startsWith("--")
			? property
			: property
					.replace(/^(webkit|moz|ms|o)(?=[A-Z])/, "-$1")
					.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
		result[name] = String(propertyValue);
	}
	return Object.keys(result).length > 0 ? result : undefined;
}

function urlTarget(target: string, tag: string, attribute: string) {
	const sanitized = sanitizer(target, tag, attribute);
	return sanitized === null ? null : encodeUrlTarget(sanitized);
}

/** Percent-encodes what a URL may not contain as is, keeping existing escapes (markdown-to-jsx's `encodeUrlTarget`). */
function encodeUrlTarget(target: string) {
	let result = "";
	for (let i = 0; i < target.length; i++) {
		const char = target[i]!;
		const code = target.charCodeAt(i);
		if (code === 0x25 && /^[0-9a-f]{2}$/i.test(target.slice(i + 1, i + 3))) {
			result += target.slice(i, i + 3);
			i += 2;
		} else if (code >= 0xd800 && code <= 0xdfff) {
			const next = target.charCodeAt(i + 1);
			if (code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
				result += encodeURI(target.slice(i, i + 2));
				i++;
			} else {
				result += char;
			}
		} else if (code <= 0x20 || code >= 123 || '"%<>[\\]^`'.includes(char)) {
			result += encodeURI(char);
		} else {
			result += char;
		}
	}
	return result;
}

type HtmlNodeField =
	| "verbatim"
	| "isClosingTag"
	| "rawBody"
	| "rawClose"
	| "rawOuter"
	| "reparseSource";

function htmlNodeFields(): Partial<Record<HtmlNodeField, string>> {
	const standardKeys = new Set(["type", "tag", "attrs", "children", "text"]);
	const keyOf = (
		node: MarkdownToJSX.ASTNode | undefined,
		matches: (value: unknown) => boolean,
	) =>
		Object.entries(node ?? {}).find(
			([key, value]) => !standardKeys.has(key) && matches(value),
		)?.[0];

	const outerProbe = '<Probe a="1">x</Probe>';
	const [outer] = parser(outerProbe);
	const [pre] = parser("<pre>x</pre>");

	return {
		verbatim: keyOf(outer, (value) => value === true),
		isClosingTag: keyOf(outer, (value) => value === false),
		rawOuter: keyOf(outer, (value) => value === outerProbe),
		reparseSource: keyOf(outer, (value) => value === undefined),
		rawBody: keyOf(pre, (value) => value === "x"),
		rawClose: keyOf(pre, (value) => value === "</pre>"),
	};
}

function rawField<F extends HtmlNodeField>(
	node: MarkdownToJSX.ASTNode,
	field: F,
): (F extends "verbatim" | "isClosingTag" ? boolean : string) | undefined {
	const key = HTML_NODE_FIELDS[field];
	if (!key) return undefined;
	return (node as unknown as Record<string, never>)[key];
}

function setVerbatim(node: MarkdownToJSX.ASTNode, verbatim: boolean) {
	const key = HTML_NODE_FIELDS.verbatim;
	if (key) (node as unknown as Record<string, unknown>)[key] = verbatim;
}

function decodeEntities(text: string) {
	if (!text.includes("&")) return text;
	return text.replace(ENTITY_REGEX, (full, inner: string) => {
		const entity = decodeEntity(inner);
		if (entity) return entity;
		if (inner[0] !== "#") return full;

		const code =
			inner[1] === "x" || inner[1] === "X"
				? Number.parseInt(inner.slice(2), 16)
				: Number.parseInt(inner.slice(1), 10);
		if (code === 0 || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff) {
			return "\uFFFD";
		}
		return String.fromCodePoint(code);
	});
}

function applyTagFilterToText(text: string) {
	return text.replace(
		TAGFILTER_REGEX,
		(_match, slash: string, tagName: string, after: string) =>
			`&lt;${slash}${tagName}${after}`,
	);
}

/** Collapses the whitespace between tags and the line breaks, leaving quoted attribute values as they are (markdown-to-jsx's `normalizeJsxReparseText`). */
function normalizeReparseText(text: string) {
	const collapse = (part: string) =>
		part.replace(/>\s+</g, "><").replace(/\n+/g, " ");
	let out = "";
	let segmentStart = 0;
	let inTag = false;
	let previous = "";
	for (let i = 0; i < text.length; i++) {
		const char = text[i]!;
		if (char === "<") {
			inTag = /[a-z]/i.test(text[i + 1] ?? "");
			previous = char;
		} else if (char === ">") {
			inTag = false;
		} else if (inTag && previous === "=" && (char === '"' || char === "'")) {
			let close = text.indexOf(char, i + 1);
			if (close === -1) close = text.length;
			out +=
				collapse(text.slice(segmentStart, i + 1)) + text.slice(i + 1, close);
			segmentStart = close;
			i = close;
			previous = char;
		} else if (!" \t\n\r".includes(char)) {
			previous = char;
		}
	}
	return (out + collapse(text.slice(segmentStart))).trim();
}

function stripVerbatim(nodes: MarkdownToJSX.ASTNode[]) {
	for (const [i, node] of nodes.entries()) {
		if (
			node.type === RuleType.htmlBlock &&
			!(
				rawField(node, "verbatim") &&
				i === nodes.length - 1 &&
				hasBledTail(node)
			)
		) {
			setVerbatim(node, false);
		}
		if ("children" in node && node.children) stripVerbatim(node.children);
	}
}

/** Whether text follows the block's own closing tag in its source */
function hasBledTail(node: MarkdownToJSX.HTMLNode) {
	const rawOuter = rawField(node, "rawOuter");
	const rawSource =
		rawOuter ??
		(rawField(node, "isClosingTag")
			? (rawField(node, "rawBody") ?? "")
			: (rawField(node, "rawBody") ?? "") + (rawField(node, "rawClose") ?? ""));
	const ownClose = `</${node.tag.toLowerCase()}>`;
	const closeIndex = rawSource.toLowerCase().indexOf(ownClose);
	if (closeIndex === -1) return false;
	return (
		rawSource
			.slice(closeIndex + ownClose.length)
			.replace(/<\/[a-z][a-z0-9-]*\s*>/gi, "")
			.trim().length > 0
	);
}

function reparsedToItself(nodes: MarkdownToJSX.ASTNode[], source: string) {
	const last = nodes.at(-1);
	if (
		last?.type !== RuleType.htmlBlock ||
		rawField(last, "verbatim") !== true
	) {
		return false;
	}
	return (
		(rawField(last, "reparseSource") || rawField(last, "rawOuter")) === source
	);
}

/** Drops closing tags, paragraphs (keeping their content) and blank text (markdown-to-jsx's `processVerbatimNode`). */
function withoutVerbatimNoise(
	node: MarkdownToJSX.ASTNode,
): MarkdownToJSX.ASTNode[] {
	if (
		(node.type === RuleType.htmlSelfClosing ||
			node.type === RuleType.htmlBlock) &&
		rawField(node, "isClosingTag")
	) {
		return [];
	}
	if (node.type === RuleType.paragraph) {
		return node.children ? node.children.flatMap(withoutVerbatimNoise) : [];
	}
	if (node.type === RuleType.text) {
		return node.text?.trim() ? [node] : [];
	}
	if (node.type === RuleType.htmlBlock && node.children) {
		return [{ ...node, children: node.children.flatMap(withoutVerbatimNoise) }];
	}
	return [node];
}

/** The nodes before and after the element's own closing tag, when the reparsed source has one (markdown-to-jsx's `findOwnCloseInAST`). */
function splitAtOwnClose(nodes: MarkdownToJSX.ASTNode[], tag: string) {
	const isOwnClose = (node: MarkdownToJSX.ASTNode) =>
		(node.type === RuleType.htmlSelfClosing ||
			node.type === RuleType.htmlBlock) &&
		Boolean(rawField(node, "isClosingTag")) &&
		node.tag.toLowerCase() === tag;

	for (const [i, node] of nodes.entries()) {
		if (node.type === RuleType.paragraph && node.children) {
			const closeIndex = node.children.findIndex(
				(child) => child.type === RuleType.htmlSelfClosing && isOwnClose(child),
			);
			if (closeIndex !== -1) {
				const before = nodes.slice(0, i);
				if (closeIndex > 0) {
					before.push({
						type: RuleType.paragraph,
						children: node.children.slice(0, closeIndex),
					});
				}
				const remaining = node.children
					.slice(closeIndex + 1)
					.filter(
						(child) =>
							!(
								child.type === RuleType.htmlSelfClosing &&
								rawField(child, "isClosingTag")
							),
					);
				return { before, after: [...remaining, ...nodes.slice(i + 1)] };
			}
		}
		if (isOwnClose(node)) {
			return { before: nodes.slice(0, i), after: nodes.slice(i + 1) };
		}
	}
	return null;
}
