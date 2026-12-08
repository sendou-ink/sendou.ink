/**
 * A moment of a scanned game as a map planner plan: its stage and mode, both
 * teams' weapons and names with who is splatted, and the objective as far as
 * the counter tells it. The coached team is team A. Positions aren't scanned,
 * so the players start off the map. Splat Zones all go to the team in control.
 */
import * as R from "remeda";
import type {
	Plan,
	PlanObjective,
	PlanPlayer,
	TeamIndex,
} from "~/features/map-planner/core/PlanDocument";
import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import * as PlanMap from "~/features/map-planner/core/PlanMap";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { formatMinutesSeconds } from "~/utils/duration";
import type { Team } from "./CoachEvents";
import {
	type ScannerMatch,
	type ScannerMatchObjectiveSample,
	swapObjectiveSampleSides,
} from "./scanner-match";

/** a read older than this tells nothing of the moment, see ScannerMatchPlayerStatus */
const READ_STALE_AFTER_S = 15;
const FALLBACK_MODE: ModeShort = "TW";

/**
 * The plan of `match` at `t` seconds into the video with `allyTeam` as team A,
 * `null` when its stage is unknown.
 */
export async function planAt({
	match,
	allyTeam,
	t,
}: {
	match: ScannerMatch;
	allyTeam: Team;
	t: number;
}): Promise<Plan | null> {
	if (match.stage === null) return null;

	const mode = match.mode ?? match.objective?.mode ?? FALLBACK_MODE;
	const objectiveSample = latestRead(match.objective?.samples ?? [], t);
	const oriented =
		objectiveSample && allyTeam === 1
			? swapObjectiveSampleSides(objectiveSample)
			: objectiveSample;
	const deadFlags = latestRead(match.playerStatus?.samples ?? [], t)?.dead;
	const teamsInPlanOrder =
		allyTeam === 0 ? ([0, 1] as const) : ([1, 0] as const);

	const board = PlanDocument.empty({ stageId: match.stage, mode });
	board.slots = teamsInPlanOrder.flatMap((matchTeam) =>
		Array.from(
			{ length: PlanDocument.SLOTS_PER_TEAM },
			(_, row): PlanPlayer | null => {
				const player = match.teams[matchTeam].players[row];
				if (!player || player.weaponId === null) return null;

				return {
					...PlanDocument.newPlayer(player.weaponId),
					label: player.name ?? "",
					status: deadFlags?.[matchTeam][row] ? "dead" : "normal",
				};
			},
		),
	);
	board.objective = objectiveOf(
		mode,
		oriented,
		mode === "SZ" && R.isNonNullish(oriented?.control)
			? await zoneCountOf(board)
			: 0,
	);

	return {
		tabs: [
			{
				id: PlanDocument.newId(),
				name: R.isNonNullish(oriented?.time)
					? formatMinutesSeconds(oriented.time)
					: "",
				board,
			},
		],
	};
}

async function zoneCountOf(board: PlanDocument.PlanDocument) {
	const data = await PlanMap.loadData(PlanMap.keyOfPlan(board));
	return data?.zones?.length ?? 0;
}

function latestRead<T extends { t: number }>(
	samples: readonly T[],
	t: number,
): T | null {
	const read = samples.findLast((sample) => sample.t <= t);
	if (!read || t - read.t > READ_STALE_AFTER_S) return null;

	return read;
}

function objectiveOf(
	mode: ModeShort,
	sample: ScannerMatchObjectiveSample | null,
	zoneCount: number,
): PlanObjective {
	const objective = PlanDocument.emptyObjective(mode);
	if (!sample) return objective;

	if (objective.mode === "SZ" && sample.control !== null) {
		const owner: TeamIndex = sample.control;
		return {
			...objective,
			zones: Object.fromEntries(
				Array.from({ length: zoneCount }, (_, zone) => [String(zone), owner]),
			),
		};
	}

	if (objective.mode === "TC" && sample.position) {
		return { ...objective, tower: (sample.position + 100) / 200 };
	}

	return objective;
}
