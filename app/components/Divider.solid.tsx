import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import styles from "./Divider.module.css";

export function Divider(props: {
	children?: JSX.Element;
	class?: string;
	smallText?: boolean;
}) {
	return (
		<div
			class={clsx(styles.divider, props.class, {
				[styles.smallText]: props.smallText,
			})}
		>
			{props.children}
		</div>
	);
}
