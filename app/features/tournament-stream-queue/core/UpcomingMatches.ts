/**
 * The stream page's upcoming list as the viewer sorted and filtered it. Rounds keep their play order and the sort
 * applies within each round (its matches are played at the same time, so the pick is usually one of them), ties
 * keeping play order. The filters leave out rounds and matches, a round left without matches is left out entirely.
 */
import type { UPCOMING_MATCH_SORTS } from "../tournament-stream-queue-search-params";
import type {
	StreamQueueUpcomingMatch,
	StreamQueueUpcomingRound,
} from "./StreamQueueBoard";

type UpcomingMatchSort = (typeof UPCOMING_MATCH_SORTS)[number];

/** The upcoming rounds sorted by `sort`, filtered to `round` (see {@link roundFilterOfBracket}) and the `team` search. */
export function arrange(
	rounds: StreamQueueUpcomingRound[],
	{
		sort,
		round,
		team,
	}: { sort: UpcomingMatchSort; round: string | null; team: string },
): StreamQueueUpcomingRound[] {
	const query = normalized(team.trim());

	return rounds.flatMap((upcomingRound) => {
		if (
			round !== null &&
			round !== upcomingRound.key &&
			round !== roundFilterOfBracket(upcomingRound.bracketIdx)
		) {
			return [];
		}

		const matches = upcomingRound.matches
			.filter(
				(match) =>
					!query ||
					match.teams.some((matchTeam) =>
						matchTeam ? normalized(matchTeam.name).includes(query) : false,
					),
			)
			.toSorted(comparators[sort]);
		if (matches.length === 0) return [];

		return [{ ...upcomingRound, matches }];
	});
}

/** The `round` filter showing every round of the bracket. */
export function roundFilterOfBracket(bracketIdx: number) {
	return `bracket-${bracketIdx}`;
}

const UNRATED = Number.MAX_SAFE_INTEGER;

const comparators: Record<
	UpcomingMatchSort,
	(a: StreamQueueUpcomingMatch, b: StreamQueueUpcomingMatch) => number
> = {
	playOrder: () => 0,
	closeness: (a, b) => favouriteWinrate(a) - favouriteWinrate(b),
	seedQuality: (a, b) => negatedSeedQuality(a) - negatedSeedQuality(b),
};

function favouriteWinrate(match: StreamQueueUpcomingMatch) {
	return match.ratings?.closeness?.favouriteWinrate ?? UNRATED;
}

function negatedSeedQuality(match: StreamQueueUpcomingMatch) {
	return match.ratings ? -match.ratings.seedQuality : UNRATED;
}

function normalized(value: string) {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();
}
