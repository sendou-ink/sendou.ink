// twin-of: MarkdownSection.tsx@c00a12a355b1
import { Markdown, type MarkdownOverrides } from "~/components/Markdown";
import styles from "./MarkdownSection.module.css";

/** Organizer-authored markdown (tournament description, rules) as prose. */
export function MarkdownSection(props: {
	children: string;
	overrides?: MarkdownOverrides;
}) {
	return (
		<section class={styles.section}>
			<Markdown overrides={props.overrides}>{props.children}</Markdown>
		</section>
	);
}
