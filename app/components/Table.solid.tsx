// twin-of: Table.tsx@8a6e937c104e
import type { JSX } from "@solidjs/web";
import styles from "./Table.module.css";

export function Table(props: { children: JSX.Element; noRowHover?: boolean }) {
	return (
		<div class={styles.container}>
			<table class={[styles.table, { [styles.noRowHover]: props.noRowHover }]}>
				{props.children}
			</table>
		</div>
	);
}
