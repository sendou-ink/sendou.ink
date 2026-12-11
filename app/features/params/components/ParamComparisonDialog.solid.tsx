// twin-of: ParamComparisonDialog.tsx@9be306867814
import * as R from "remeda";
import { For } from "solid-js";
import { SendouDialog } from "~/components/elements/Dialog";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as WeaponParams from "../core/WeaponParams";
import type {
	ParamComparisonEntry,
	WeaponParamKind,
} from "../weapon-params-types";
import styles from "./ParamComparisonDialog.module.css";
import { WeaponParamImage } from "./WeaponParamsTable";

/** Horizontal bar chart of one parameter across the visible weapons, scaled to the largest absolute value. */
export function ParamComparisonDialog(props: {
	kind: WeaponParamKind;
	label: string;
	entries: ParamComparisonEntry[];
	currentWeaponId: number;
	onClose: () => void;
}) {
	const { t } = useTranslation(["params"]);

	const sortedEntries = () =>
		R.sortBy(props.entries, [(entry) => entry.value, "desc"]);
	const maxValue = () =>
		Math.max(...props.entries.map((entry) => Math.abs(entry.value)));

	return (
		<SendouDialog
			heading={t("params:compare.heading", { parameter: props.label })}
			onClose={props.onClose}
		>
			<div class={styles.bars}>
				<For each={sortedEntries()} keyed={(entry) => entry.weaponId}>
					{(entry) => (
						<div class={styles.row}>
							<div class={styles.weapon}>
								<WeaponParamImage
									kind={props.kind}
									id={entry().weaponId}
									size={28}
								/>
								<span class={[styles.name, "truncate"]}>{entry().name}</span>
							</div>
							<div class={styles.barTrack}>
								<div
									class={[
										styles.barFill,
										{
											[styles.barFillCurrent]:
												entry().weaponId === props.currentWeaponId,
										},
									]}
									style={{
										width: `${maxValue() === 0 ? 0 : (Math.abs(entry().value) / maxValue()) * 100}%`,
									}}
								/>
							</div>
							<span class={styles.value}>
								{WeaponParams.formatValue(entry().value)}
							</span>
						</div>
					)}
				</For>
			</div>
		</SendouDialog>
	);
}
