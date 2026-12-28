import {
	swapObjectiveSampleSides,
	swapPlayerStatusSampleSides,
} from "~/features/scanner/core/scanner-match";
import type {
	IngestedScoreboardData,
	IngestedScoreboardPlayer,
	IngestedScoreboardTimelines,
} from "~/features/scanner-ingest/core/Scoreboards";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import type { ObjectiveTimelineEvent } from "../ObjectiveTimeline";
import type { PlayerStatusTimelineSample } from "../PlayerStatusTimeline";
import type { TimelineMap } from "./MatchTimeline";
import type { WeaponPoolWeapon } from "./WeaponPool";

/** Ingested scoreboard rows come winning team first, 4 players per side. */
const SCOREBOARD_PLAYERS_PER_TEAM = 4;

/**
 * Maps a game's ingested scoreboard (stored winner-first) onto the alpha/bravo shape the timeline renders.
 *
 * @param loadTimelines reads the samples of a scoreboard sent without them, once its details are opened
 */
export function resolveTimelineScoreboard(
	data: IngestedScoreboardData | undefined,
	alphaIsWinner: boolean,
	loadTimelines?: () => Promise<IngestedScoreboardTimelines>,
): TimelineMap["scoreboard"] {
	if (!data) return undefined;

	const toTimelinePlayers = (players: IngestedScoreboardData["players"]) =>
		players.map((player) => ({
			name: player.name,
			weaponSplId: player.weaponSplId,
			ka: player.ka,
			d: player.d,
			s: player.s,
			paint: player.paint,
			abilities: player.abilities,
		}));

	const winnerRows = data.players.slice(0, SCOREBOARD_PLAYERS_PER_TEAM);
	const loserRows = data.players.slice(SCOREBOARD_PLAYERS_PER_TEAM);
	const toAlphaFirst = ([winnerScore, loserScore]: [
		number | null,
		number | null,
	]): [number | null, number | null] =>
		alphaIsWinner ? [winnerScore, loserScore] : [loserScore, winnerScore];
	const toTimelines = (timelines: IngestedScoreboardTimelines) => ({
		objective: toTimelineObjective(timelines.objective, alphaIsWinner),
		playerStatus: toTimelinePlayerStatus(timelines.playerStatus, alphaIsWinner),
	});

	return {
		scores: toAlphaFirst(data.scores),
		objectiveScores: toAlphaFirst(data.objectiveScores),
		alpha: toTimelinePlayers(alphaIsWinner ? winnerRows : loserRows),
		bravo: toTimelinePlayers(alphaIsWinner ? loserRows : winnerRows),
		timelines: data.hasTimelines
			? () =>
					loadTimelines ? loadTimelines().then(toTimelines) : toTimelines(data)
			: undefined,
		replays: data.replays,
	};
}

/**
 * One team's weapons for a map row: each roster member's reported weapon, gaps filled from the
 * ingested scoreboard rows no member accounts for. A userless ingested row counts as accounted
 * for once a member reported its weapon (multiset count), else the weapon would show twice.
 *
 * @param linkedWeapons per roster member (null = none); result is index-aligned, fills marked unverified
 * @param tournamentTeamId the team's side id in the game result (tournament team or SendouQ group id)
 */
export function resolveTimelineWeapons({
	linkedWeapons,
	ingestedPlayers,
	tournamentTeamId,
}: {
	linkedWeapons: (MainWeaponId | null)[];
	ingestedPlayers: IngestedScoreboardPlayer[];
	tournamentTeamId: number;
}): WeaponPoolWeapon[] {
	const accountedForCounts = new Map<MainWeaponId, number>();
	for (const weapon of linkedWeapons) {
		if (weapon === null) continue;
		accountedForCounts.set(weapon, (accountedForCounts.get(weapon) ?? 0) + 1);
	}

	const unlinkedIngested = ingestedPlayers.flatMap((player) => {
		if (
			player.userId !== undefined ||
			player.weaponSplId === null ||
			player.tournamentTeamId !== tournamentTeamId
		) {
			return [];
		}

		const accountedFor = accountedForCounts.get(player.weaponSplId) ?? 0;
		if (accountedFor > 0) {
			accountedForCounts.set(player.weaponSplId, accountedFor - 1);
			return [];
		}

		return [player.weaponSplId];
	});

	let unlinkedIdx = 0;
	return linkedWeapons.map((linked) => {
		if (linked !== null) return linked;

		const ingested = unlinkedIngested[unlinkedIdx++];
		return ingested !== undefined
			? { weaponSplId: ingested, unverified: true }
			: null;
	});
}

/** Stored counter samples are winner-first; the timeline charts alpha-first. */
function toTimelineObjective(
	objective: IngestedScoreboardData["objective"],
	alphaIsWinner: boolean,
): ObjectiveTimelineEvent[] | undefined {
	if (!objective) return undefined;

	return objective.samples.map((sample) => {
		const { t, ...data } = alphaIsWinner
			? sample
			: swapObjectiveSampleSides(sample);
		return { t, data };
	});
}

/** Stored status samples are winner-first; the timeline charts alpha-first. */
function toTimelinePlayerStatus(
	playerStatus: IngestedScoreboardData["playerStatus"],
	alphaIsWinner: boolean,
): PlayerStatusTimelineSample[] | undefined {
	if (!playerStatus) return undefined;

	return playerStatus.samples.map((sample) => {
		const { t, special, dead } = alphaIsWinner
			? sample
			: swapPlayerStatusSampleSides(sample);
		return { t, special, dead };
	});
}
