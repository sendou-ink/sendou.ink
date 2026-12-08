// twin-of: ComparisonBar.tsx@cb179a1091a3
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./ComparisonBar.module.css";

/** Bar filled up to the weapon's value with a marker at all weapons' value, both given as a percentage of the bar. */
export function ComparisonBar(props: {
	value: number;
	comparisonValue: number;
	label: string;
	size?: "small" | "medium";
}) {
	return (
		<div
			role="img"
			aria-label={props.label}
			class={styles.bar}
			data-size={props.size ?? "medium"}
		>
			<div
				class={styles.fill}
				style={{ width: `${Math.min(props.value, 100)}%` }}
			/>
			<div
				class={styles.marker}
				style={{
					"inset-inline-start": `${Math.min(props.comparisonValue, 100)}%`,
				}}
			/>
		</div>
	);
}

/** Explains the colors of `<ComparisonBar />`. */
export function ComparisonBarLegend(props: { weaponName: string }) {
	const { t } = useTranslation(["builds"]);

	return (
		<div class="stack horizontal md flex-wrap text-xs text-lighter">
			<span class="stack horizontal xs items-center">
				<span class={styles.fillSwatch} />
				{props.weaponName}
			</span>
			<span class="stack horizontal xs items-center">
				<span class={styles.markerSwatch} />
				{t("builds:stats.allWeapons")}
			</span>
		</div>
	);
}
