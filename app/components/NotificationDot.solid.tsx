import clsx from "clsx";
import styles from "./NotificationDot.module.css";

export function NotificationDot(props: { class?: string; testId?: string }) {
	return (
		<span
			class={clsx(styles.dotWrapper, props.class)}
			data-testid={props.testId}
		>
			<span class={styles.pulse} />
			<span class={styles.dot} />
		</span>
	);
}
