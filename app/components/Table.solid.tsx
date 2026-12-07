import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import styles from "./Table.module.css";

export function Table(props: { children: JSX.Element; noRowHover?: boolean }) {
	return (
		<div class={styles.container}>
			<table
				class={clsx(styles.table, { [styles.noRowHover]: props.noRowHover })}
			>
				{props.children}
			</table>
		</div>
	);
}
