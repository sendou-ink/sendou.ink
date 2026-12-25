import type { JSX } from "@solidjs/web";
import styles from "./FilterChip.module.css";

export function FilterChip(props: {
	isSelected: boolean;
	onChange: (isSelected: boolean) => void;
	/** What a short label stands for, as the tooltip and the name read out. */
	title?: string;
	children: JSX.Element;
}) {
	return (
		<button
			type="button"
			class={styles.chip}
			aria-pressed={props.isSelected ? "true" : "false"}
			aria-label={props.title}
			title={props.title}
			onClick={() => props.onChange(!props.isSelected)}
		>
			{props.children}
		</button>
	);
}
