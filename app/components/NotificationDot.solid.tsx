// twin-of: NotificationDot.tsx@fce3476df553
import styles from "./NotificationDot.module.css";

export function NotificationDot(props: { class?: string; testId?: string }) {
	return (
		<span class={[styles.dotWrapper, props.class]} data-testid={props.testId}>
			<span class={styles.pulse} />
			<span class={styles.dot} />
		</span>
	);
}
