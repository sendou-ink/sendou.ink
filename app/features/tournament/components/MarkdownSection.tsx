import type { MarkdownToJSX } from "markdown-to-jsx/react";
import { Markdown } from "~/components/Markdown";
import styles from "./MarkdownSection.module.css";

/** Organizer-authored markdown (tournament description, rules) as prose. */
export function MarkdownSection({
	children,
	overrides,
}: {
	children: string;
	overrides?: MarkdownToJSX.Overrides;
}) {
	return (
		<section className={styles.section}>
			<Markdown overrides={overrides}>{children}</Markdown>
		</section>
	);
}
