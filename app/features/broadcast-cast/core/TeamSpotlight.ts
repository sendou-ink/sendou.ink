import * as R from "remeda";
import type {
	BracketData,
	MatchData,
} from "~/features/tournament-bracket/core/engine/types";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import type {
	BroadcastBracketTeam,
	BroadcastTeamRecord,
	BroadcastTeamSet,
	BroadcastTeamSpotlight,
} from "../broadcast-cast-types";
import * as BracketFocus from "./BracketFocus";

const SECTION_ORDER = ["winners", "losers", "finals"] as const;

interface GameResult {
	matchId: number;
	mode: ModeShort;
	stageId: StageId;
	winnerTeamId: number;
	/** When it was reported, in any unit as long as it is the same for every game. */
	createdAt: number;
}

/**
 * The team's tournament so far for the team scene: its finished sets in the order it played them, the ones being
 * played, then the next one (once its opponent or round is known), its record and how it did per mode. The featured
 * match is shown as far as the view shows it, so a result not on air yet doesn't spoil it, neither does its winner
 * advancing.
 */
export function build({
	teamId,
	brackets,
	games,
	featured,
	teamById,
	roundLabelOf,
}: {
	teamId: number;
	/** The tournament's started brackets in the order they were played. */
	brackets: Array<{ data: BracketData }>;
	/** Reported games of the team's sets, in playing order. */
	games: GameResult[];
	featured: BracketFocus.FeaturedMatch | null;
	teamById: (id: number) => BroadcastBracketTeam | null;
	roundLabelOf: (matchId: number) => string;
}): Pick<BroadcastTeamSpotlight, "sets" | "record" | "modes"> {
	const allSets = brackets.flatMap(({ data }) =>
		inPlayingOrder(
			teamMatchesInBracketOrder(
				BracketFocus.asOnAir(data, featured),
				teamId,
			).map((match) => {
				const matchGames = games.filter((game) => game.matchId === match.id);

				return {
					set: toSet({
						match,
						teamId,
						isFeatured: match.id === featured?.id,
						games: matchGames.slice(
							0,
							match.id === featured?.id
								? featured.progress.resultCount
								: undefined,
						),
						teamById,
						roundLabelOf,
					}),
					playedAt:
						matchGames.length > 0
							? Math.max(...matchGames.map((game) => game.createdAt))
							: null,
				};
			}),
		),
	);
	const nextSet = allSets.find((set) => set.status === "upcoming");
	const sets = [
		...allSets.filter((set) => set.status === "win" || set.status === "loss"),
		...allSets.filter((set) => set.status === "live"),
		...(nextSet ? [nextSet] : []),
	];

	return { sets, record: record(sets), modes: modeRecords(sets) };
}

/** The sets with the finished ones put in the order they were played in place of each other, those without games (e.g. a walkover) staying where they are. */
function inPlayingOrder(
	sets: Array<{ set: BroadcastTeamSet; playedAt: number | null }>,
) {
	const isTimed = (entry: (typeof sets)[number]) =>
		entry.playedAt !== null &&
		(entry.set.status === "win" || entry.set.status === "loss");
	const timed = R.sortBy(sets.filter(isTimed), (entry) => entry.playedAt!);

	return sets.map((entry) => (isTimed(entry) ? timed.shift()! : entry).set);
}

function teamMatchesInBracketOrder(data: BracketData, teamId: number) {
	const groupNumberById = new Map(
		data.group.map((group) => [group.id, group.number]),
	);
	const roundById = new Map(data.round.map((round) => [round.id, round]));

	return R.sortBy(
		data.match.filter(
			(match) =>
				match.opponent1 &&
				match.opponent2 &&
				(match.opponent1.id === teamId || match.opponent2.id === teamId),
		),
		(match) => groupNumberById.get(match.groupId) ?? 0,
		// a team plays a double elimination bracket's winners rounds first, then losers, then the finals
		(match) => {
			const section = roundById.get(match.roundId)?.section;
			return section ? SECTION_ORDER.indexOf(section) : 0;
		},
		(match) => roundById.get(match.roundId)?.number ?? 0,
		(match) => match.number,
	);
}

function toSet({
	match,
	teamId,
	isFeatured,
	games,
	teamById,
	roundLabelOf,
}: {
	match: MatchData;
	teamId: number;
	isFeatured: boolean;
	games: GameResult[];
	teamById: (id: number) => BroadcastBracketTeam | null;
	roundLabelOf: (matchId: number) => string;
}): BroadcastTeamSet {
	const ownSide = match.opponent1?.id === teamId ? "opponent1" : "opponent2";
	const own = match[ownSide];
	const opponent = match[ownSide === "opponent1" ? "opponent2" : "opponent1"];
	const hasScores =
		typeof own?.score === "number" || typeof opponent?.score === "number";

	return {
		matchId: match.id,
		roundLabel: roundLabelOf(match.id),
		opponent: typeof opponent?.id === "number" ? teamById(opponent.id) : null,
		scores: [own?.score ?? 0, opponent?.score ?? 0],
		status: match.winnerSide
			? match.winnerSide === ownSide
				? "win"
				: "loss"
			: isFeatured || hasScores
				? "live"
				: "upcoming",
		games: games.map((game) => ({
			mode: game.mode,
			stageId: game.stageId,
			isWin: game.winnerTeamId === teamId,
		})),
	};
}

function record(sets: BroadcastTeamSet[]): BroadcastTeamRecord {
	const played = sets.filter((set) => set.status !== "upcoming");

	return {
		setWins: played.filter((set) => set.status === "win").length,
		setLosses: played.filter((set) => set.status === "loss").length,
		mapWins: R.sumBy(played, (set) => set.scores[0]),
		mapLosses: R.sumBy(played, (set) => set.scores[1]),
	};
}

function modeRecords(sets: BroadcastTeamSet[]) {
	const games = sets.flatMap((set) => set.games);

	return modesShort.flatMap((mode) => {
		const ofMode = games.filter((game) => game.mode === mode);
		if (ofMode.length === 0) return [];

		const wins = ofMode.filter((game) => game.isWin).length;

		return [{ mode, wins, losses: ofMode.length - wins }];
	});
}
