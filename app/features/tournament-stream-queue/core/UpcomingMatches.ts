/**
 * The stream page's upcoming list as the viewer sorted and filtered it. Rounds keep their play order and the sort
 * applies within each round (its matches are played at the same time, so the pick is usually one of them), ties
 * keeping play order. The filters leave out rounds and matches, a round left without matches is left out entirely.
 * Unless the viewer asks for all of them, matches far off (or with no estimate of when they become playable) are left
 * out too.
 */
import { minutesToMilliseconds } from "~/utils/dates";
import { removeDiacritics } from "~/utils/strings";
import type { UPCOMING_MATCH_SORTS } from "../tournament-stream-queue-search-params";
import type {
	StreamQueueUpcomingMatch,
	StreamQueueUpcomingRound,
} from "./StreamQueueBoard";

/** Matches expected to become playable further out than this are far off. */
export const FAR_OFF_MINUTES = 90;

/** Sorts a match with no value to sort by last. */
const UNRATED = Number.MAX_SAFE_INTEGER;

type UpcomingMatchSort = (typeof UPCOMING_MATCH_SORTS)[number];

const COMPARATORS: Record<
	UpcomingMatchSort,
	(a: StreamQueueUpcomingMatch, b: StreamQueueUpcomingMatch) => number
> = {
	playOrder: () => 0,
	closeness: (a, b) => favouriteWinrate(a) - favouriteWinrate(b),
	seedQuality: (a, b) => negatedSeedQuality(a) - negatedSeedQuality(b),
	eta: (a, b) => etaOf(a) - etaOf(b),
};

/**
 * The upcoming rounds sorted by `sort`, filtered to `round` (see {@link roundFilterOfBracket}) and the `team` search,
 * with far off matches left out unless `showAll`. `farOffCount`: the matches the other filters let through that were
 * left out for being far off.
 */
export function arrange(
	rounds: StreamQueueUpcomingRound[],
	{
		sort,
		round,
		team,
		showAll,
		now,
	}: {
		sort: UpcomingMatchSort;
		round: string | null;
		team: string;
		showAll: boolean;
		/** Timestamp in milliseconds. */
		now: number;
	},
): { rounds: StreamQueueUpcomingRound[]; farOffCount: number } {
	const query = normalized(team.trim());
	const isFarOff = (match: StreamQueueUpcomingMatch) =>
		!match.eta ||
		match.eta.earliest - now > minutesToMilliseconds(FAR_OFF_MINUTES);
	let farOffCount = 0;

	const arranged = rounds.flatMap((upcomingRound) => {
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
			.filter((match) => {
				if (showAll || !isFarOff(match)) return true;

				farOffCount++;
				return false;
			})
			.toSorted(COMPARATORS[sort]);
		if (matches.length === 0) return [];

		return [{ ...upcomingRound, matches }];
	});

	return { rounds: arranged, farOffCount };
}

/** The `round` filter showing every round of the bracket. */
export function roundFilterOfBracket(bracketIdx: number) {
	return `bracket-${bracketIdx}`;
}

function etaOf(match: StreamQueueUpcomingMatch) {
	return match.eta ? match.eta.earliest + match.eta.latest : UNRATED;
}

function favouriteWinrate(match: StreamQueueUpcomingMatch) {
	return match.ratings?.closeness?.favouriteWinrate ?? UNRATED;
}

function negatedSeedQuality(match: StreamQueueUpcomingMatch) {
	return match.ratings ? -match.ratings.seedQuality : UNRATED;
}

function normalized(value: string) {
	return removeDiacritics(value).toLowerCase();
}
