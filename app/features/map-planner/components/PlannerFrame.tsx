import type { JSX } from "@solidjs/web";
import styles from "./PlannerFrame.module.css";

/** Full-screen surface of the map planner that hides the site layout; rendered empty until the planner loads. */
export function PlannerFrame(props: {
	children?: JSX.Element;
	onDragStart?: JSX.EventHandler<HTMLDivElement, DragEvent>;
}) {
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: only cancels the browser's native drag of the planner's UI
		<div
			class={styles.frame}
			onDragStart={(event) => props.onDragStart?.(event)}
		>
			{props.children}
		</div>
	);
}
