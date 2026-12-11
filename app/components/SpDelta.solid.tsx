// twin-of: SpDelta.tsx@1a0c9883d32c
import * as R from "remeda";
import { ChevronDown, ChevronUp } from "~/components/icons/lucide";
import styles from "./SpDelta.module.css";

/** SP change as a colored chevron (none for zero) and the size. */
export function SpDelta(props: { diff: number }) {
	const rounded = () => R.round(props.diff, 2);

	return (
		<span class={styles.container}>
			{rounded() === 0 ? null : rounded() > 0 ? (
				<ChevronUp
					size="1.25em"
					strokeWidth={3}
					class={`${styles.icon} text-success`}
				/>
			) : (
				<ChevronDown
					size="1.25em"
					strokeWidth={3}
					class={`${styles.icon} text-warning`}
				/>
			)}
			<span>{Math.abs(rounded())}SP</span>
		</span>
	);
}
