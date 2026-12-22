/**
 * A player's records of maps won and lost, one per mode and stage, worked out from the games they
 * played in SendouQ and ranked tournaments. Summed and shaped here for the pages that show them.
 */

import * as R from "remeda";
import type {
	MapResult,
	WinLoss,
} from "~/features/match-profile/core/MapWinRates";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";

export type { MapResult };

/** Adds up the records that are of the same mode and stage. */
export function merge(results: MapResult[]): MapResult[] {
	return Object.values(
		R.groupBy(results, ({ mode, stageId }) => `${mode}-${stageId}`),
	).map((ofSameMap) => ({
		mode: ofSameMap[0].mode,
		stageId: ofSameMap[0].stageId,
		...total(ofSameMap),
	}));
}

/** The record over every mode and stage. */
export function total(results: MapResult[]): WinLoss {
	return {
		wins: R.sumBy(results, (result) => result.wins),
		losses: R.sumBy(results, (result) => result.losses),
	};
}

/** The records keyed by stage and then mode. Expects one per mode and stage, see {@link merge}. */
export function byStage(results: MapResult[]) {
	const stages: Partial<Record<StageId, Partial<Record<ModeShort, WinLoss>>>> =
		{};

	for (const { mode, stageId, wins, losses } of results) {
		stages[stageId] = { ...stages[stageId], [mode]: { wins, losses } };
	}

	return stages;
}
