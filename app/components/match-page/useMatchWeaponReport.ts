import type { Accessor } from "solid-js";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useMutation } from "~/hooks/useMutation";
import { useRecentlyReportedWeapons } from "~/hooks/useRecentlyReportedWeapons";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { weaponReportActionSchema } from "./match-page-schemas";
import type { WeaponReporterMap, WeaponReporterProps } from "./WeaponReporter";

/** Calls of the page's weapon report mutations (`api/*-mutations.ts`), with the map's index in the match's map list. */
export interface WeaponReportMutations {
	report: (report: {
		mapIndex: number;
		weaponSplId: MainWeaponId;
	}) => Promise<unknown>;
	undo: (undo: { mapIndex: number }) => Promise<unknown>;
}

/**
 * Wires `<WeaponReporter />` to the page's weapon report mutations (`mutations`) or else its route's
 * `REPORT_WEAPON` / `UNDO_WEAPON_REPORT` actions, and the locally persisted recently-reported list. `maps` are the
 * maps the viewer can report for, in play order with their `mapIndex` in the match's map list (sat out maps have no
 * entry).
 *
 * The returned props' reactive fields are getters, spread them as they are: `<WeaponReporter {...report} />`.
 */
export function useMatchWeaponReport(
	args: Accessor<{
		maps: WeaponReporterMap[];
		pastReported: { mapIndex: number; weaponSplId: MainWeaponId }[];
		weaponPoolIds?: MainWeaponId[];
	}>,
	mutations?: WeaponReportMutations,
): WeaponReporterProps {
	const reportWeapon = mutations ? useMutation(mutations.report) : undefined;
	const undoWeaponReport = mutations ? useMutation(mutations.undo) : undefined;
	// XXX: drop the route action once the lobby and tournament match pages pass their mutations
	const weaponReport = mutations
		? undefined
		: useActionSubmit(weaponReportActionSchema);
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
			return weaponReport
				? weaponReport.state() !== "idle"
				: reportWeapon!.pending() || undoWeaponReport!.pending();
		},
		onSubmit: (weaponSplId) => {
			addRecentlyReportedWeapon(weaponSplId);
			const mapIndex = nextMapIndex();
			if (mapIndex < 0) return;
			if (reportWeapon) {
				void reportWeapon({ weaponSplId, mapIndex });
				return;
			}
			weaponReport!.submit("REPORT_WEAPON", {
				weaponSplId,
				mapIndex,
			});
		},
		onUndo: () => {
			const mapIndex = undoMapIndex();
			if (mapIndex < 0) return;
			if (undoWeaponReport) {
				void undoWeaponReport({ mapIndex });
				return;
			}
			weaponReport!.submit("UNDO_WEAPON_REPORT", { mapIndex });
		},
	};
}
