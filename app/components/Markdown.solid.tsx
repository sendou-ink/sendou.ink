// twin-of: Markdown.tsx@73d98f7d1e41
import { dynamic, type JSX } from "@solidjs/web";
import { createMemo } from "solid-js";
import * as MarkdownTree from "./markdown-tree";

export type { MarkdownOverrides } from "./markdown-tree";

/** Renders user markdown, only the elements and attributes `MarkdownHtml` allows: no user content goes through `innerHTML`. */
export function Markdown(props: {
	children: string;
	/** Tags rendered by a component of the caller, e.g. a macro. Without one a tag outside the allowlist is unwrapped. */
	overrides?: MarkdownTree.MarkdownOverrides;
}) {
	const tree = createMemo(() =>
		MarkdownTree.build(props.children, props.overrides),
	);

	return <>{renderNodes(tree())}</>;
}

function renderNodes(nodes: MarkdownTree.MarkdownTreeNode[]): JSX.Element[] {
	return nodes.map((node) => {
		if (typeof node === "string") return node;

		const Element = dynamic(() => htmlTagName(node.tag));
		return (
			<Element {...node.attrs}>
				{node.children.length > 0 ? renderNodes(node.children) : undefined}
			</Element>
		);
	});
}

/** Solid creates a `font` as the SVG element of that name, an upper-cased name is created as HTML (and parsed to the same DOM from the server's HTML) */
function htmlTagName(tag: MarkdownTree.MarkdownTreeElement["tag"]) {
	return tag === "font" ? "FONT" : tag;
}
