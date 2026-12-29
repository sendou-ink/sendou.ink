import { dynamic, type JSX } from "@solidjs/web";
import { NoHydration, Show } from "solid-js";
import styles from "./Markdown.module.css";
import * as MarkdownTree from "./markdown-tree";

export type { MarkdownOverrides } from "./markdown-tree";

/**
 * Renders user markdown in an element of its own, only the elements and attributes `MarkdownHtml` allows: no user
 * content goes through `innerHTML`. Without `overrides` the output is static, so hydration keeps the server's
 * elements as they are instead of parsing the markdown again.
 */
export function Markdown(props: {
	children: string;
	class?: string;
	/** Tags rendered by a component of the caller, e.g. a macro. Without one a tag outside the allowlist is unwrapped. */
	overrides?: MarkdownTree.MarkdownOverrides;
}) {
	return (
		// keyed: nothing tracks the elements `NoHydration` left in place, so another text gets a new element
		<Show when={props.children} keyed>
			{(markdown) => (
				<div class={[styles.markdown, props.class]}>
					<Show
						when={props.overrides}
						keyed
						fallback={
							<NoHydration>
								{renderNodes(MarkdownTree.build(markdown))}
							</NoHydration>
						}
					>
						{(overrides) =>
							renderNodes(MarkdownTree.build(markdown, overrides))
						}
					</Show>
				</div>
			)}
		</Show>
	);
}

function renderNodes(nodes: MarkdownTree.MarkdownTreeNode[]): JSX.Element[] {
	return nodes.map((node) => {
		if (typeof node === "string") return node;

		const Element = dynamic(() => htmlTagName(node.tag), { static: true });
		// no `children` when empty: the server reads none for a void element (`<br>`), which shifted the hydration keys after it
		if (node.children.length === 0) return <Element {...node.attrs} />;

		return <Element {...node.attrs}>{renderNodes(node.children)}</Element>;
	});
}

/** Solid creates a `font` as the SVG element of that name, an upper-cased name is created as HTML (and parsed to the same DOM from the server's HTML) */
function htmlTagName(tag: MarkdownTree.MarkdownTreeElement["tag"]) {
	return tag === "font" ? "FONT" : tag;
}
