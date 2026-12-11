// twin-of: MatchPage.tsx@b377ea5fb185
import type { JSX } from "@solidjs/web";
import styles from "./MatchPage.module.css";

export function MatchPage(props: { children?: JSX.Element; class?: string }) {
	return <div class={[styles.root, props.class]}>{props.children}</div>;
}
