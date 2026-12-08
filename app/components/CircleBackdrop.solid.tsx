// twin-of: CircleBackdrop.tsx@fcac86880ba3
import type { JSX } from "@solidjs/web";
import styles from "./CircleBackdrop.module.css";

/**
 * Places a circle behind its content (e.g. a weapon image) so that
 * asymmetric images still read as visually centered. The circle takes the
 * content's layout size (so it lines up with e.g. avatars of the same size)
 * and the content is scaled up visually to overflow its edge.
 */
export function CircleBackdrop(props: {
	children: JSX.Element;
	bordered?: boolean;
	class?: string;
}) {
	return (
		<div
			class={[
				styles.circleBackdrop,
				props.class,
				{ [styles.bordered]: props.bordered },
			]}
		>
			{props.children}
		</div>
	);
}
