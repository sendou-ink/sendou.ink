// twin-of: Divider.tsx@6514a5b39b6b
import type { JSX } from "@solidjs/web";
import styles from "./Divider.module.css";

export function Divider(props: {
	children?: JSX.Element;
	class?: string;
	smallText?: boolean;
}) {
	return (
		<div
			class={[
				styles.divider,
				props.class,
				{ [styles.smallText]: props.smallText },
			]}
		>
			{props.children}
		</div>
	);
}
