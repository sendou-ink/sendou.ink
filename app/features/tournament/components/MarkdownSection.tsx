import { Markdown, type MarkdownOverrides } from "~/components/Markdown";
import styles from "./MarkdownSection.module.css";

/** Organizer-authored markdown (tournament description, rules) as prose. */
export function MarkdownSection(props: {
	children: string;
	overrides?: MarkdownOverrides;
}) {
	return (
		<Markdown class={styles.section} overrides={props.overrides}>
			{props.children}
		</Markdown>
	);
}
