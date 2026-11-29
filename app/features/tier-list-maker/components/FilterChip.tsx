import type { ReactNode } from "react";
import styles from "./FilterChip.module.css";

/** A chip toggling one filter of the item pool, pressed while the filter is on. */
export function FilterChip({
	isSelected,
	onChange,
	title,
	children,
}: {
	isSelected: boolean;
	onChange: (isSelected: boolean) => void;
	/** What a short label stands for, as the tooltip and the name read out. */
	title?: string;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			className={styles.chip}
			aria-pressed={isSelected}
			aria-label={title}
			title={title}
			onClick={() => onChange(!isSelected)}
		>
			{children}
		</button>
	);
}
