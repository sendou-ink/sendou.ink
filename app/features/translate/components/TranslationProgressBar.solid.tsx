// twin-of: TranslationProgressBar.tsx@46c880db00a8
import styles from "./TranslationProgressBar.module.css";

export function TranslationProgressBar(props: {
	translated: number;
	total: number;
}) {
	const percentage = () =>
		props.total === 0
			? 100
			: Math.floor((props.translated / props.total) * 100);

	return (
		<div class={styles.container}>
			<progress class={styles.bar} value={props.translated} max={props.total} />
			<div class={styles.labels}>
				<span>
					{props.translated} / {props.total} translated
				</span>
				<span>{percentage()}%</span>
			</div>
		</div>
	);
}
