// twin-of: useMatchWeaponReport.ts@68556ef1bf12
import type { Accessor } from "solid-js";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useRecentlyReportedWeapons } from "~/hooks/useRecentlyReportedWeapons";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { weaponReportActionSchema } from "./match-page-schemas";
import type { WeaponReporterMap, WeaponReporterProps } from "./WeaponReporter";

/**
 * Wires `<WeaponReporter />` to the `REPORT_WEAPON` / `UNDO_WEAPON_REPORT` actions and the
 * locally persisted recently-reported list. `maps` are the maps the viewer can report for, in
 * play order with their `mapIndex` in the match's map list (sat out maps have no entry).
 *
 * The returned props' reactive fields are getters, spread them as they are: `<WeaponReporter {...report} />`.
 */
export function useMatchWeaponReport(
	args: Accessor<{
		maps: WeaponReporterMap[];
		pastReported: { mapIndex: number; weaponSplId: MainWeaponId }[];
		weaponPoolIds?: MainWeaponId[];
	}>,
): WeaponReporterProps {
	const weaponReport = useActionSubmit(weaponReportActionSchema);
	const { recentlyReportedWeapons, addRecentlyReportedWeapon } =
		useRecentlyReportedWeapons();

	const nextMapIndex = () => {
		const reportedMapIndexes = new Set(
			args().pastReported.map((w) => w.mapIndex),
		);

		return (
			args().maps.find((map) => !reportedMapIndexes.has(map.mapIndex))
				?.mapIndex ?? -1
		);
	};
	const undoMapIndex = () =>
		args().pastReported.reduce((max, w) => Math.max(max, w.mapIndex), -1);

	return {
		get maps() {
			return args().maps;
		},
		get pastReported() {
			return [...args().pastReported]
				.sort((a, b) => a.mapIndex - b.mapIndex)
				.map((w) => w.weaponSplId);
		},
		get nextMapIndex() {
			return nextMapIndex();
		},
		get quickSelectWeaponIds() {
			return recentlyReportedWeapons();
		},
		get weaponPoolIds() {
			return args().weaponPoolIds;
		},
		get isSubmitting() {
			return weaponReport.state() !== "idle";
		},
		onSubmit: (weaponSplId) => {
			addRecentlyReportedWeapon(weaponSplId);
			const mapIndex = nextMapIndex();
			if (mapIndex < 0) return;
			weaponReport.submit("REPORT_WEAPON", {
				weaponSplId,
				mapIndex,
			});
		},
		onUndo: () => {
			const mapIndex = undoMapIndex();
			if (mapIndex < 0) return;
			weaponReport.submit("UNDO_WEAPON_REPORT", { mapIndex });
		},
	};
}
