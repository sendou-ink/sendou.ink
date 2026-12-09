import type * as React from "react";
import styles from "./PlannerFrame.module.css";

/** Full-screen surface of the map planner that hides the site layout; rendered empty until the planner loads. */
export function PlannerFrame({
	children,
	onDragStart,
}: {
	children?: React.ReactNode;
	onDragStart?: React.DragEventHandler<HTMLDivElement>;
}) {
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: only cancels the browser's native drag of the planner's UI
		<div className={styles.frame} onDragStart={onDragStart}>
			{children}
		</div>
	);
}
