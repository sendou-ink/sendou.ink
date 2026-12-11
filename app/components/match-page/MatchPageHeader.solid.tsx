// twin-of: MatchPageHeader.tsx@795fd46833bf
import type { JSX } from "@solidjs/web";
import { children } from "solid-js";
import styles from "./MatchPageHeader.module.css";

export function MatchPageHeader(props: {
	children: JSX.Element;
	subtitle: string;
	topRight?: JSX.Element;
}) {
	const topRight = children(() => props.topRight);

	return (
		<div class={styles.root}>
			<div class={styles.heading}>
				<h2 class={styles.title}>{props.children}</h2>
				<div class={styles.subtitle}>{props.subtitle}</div>
			</div>
			{topRight() ? <div>{topRight()}</div> : null}
		</div>
	);
}
