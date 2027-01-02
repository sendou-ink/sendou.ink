import { Config } from "~/config";
import * as Seasons from "../../mmr/core/Seasons";

const SUNDAY = 7;

/** Lets the voting page be tested outside a voting window. */
const VOTING_ALWAYS_OPEN =
	process.env.NODE_ENV === "development" && !Config.prodMode;

interface VotingRange {
	startsAt: Temporal.Instant;
	endsAt: Temporal.Instant;
}

export function lastCompletedVotingMonth(
	now = Temporal.Now.instant(),
): Temporal.PlainYearMonth {
	let match: VotingRange | null = null;
	for (const season of Seasons.list) {
		const range = seasonToVotingRange(season);

		const nowToEnd = Temporal.Instant.compare(now, range.endsAt);
		if (nowToEnd > 0) {
			match = range;
		} else if (nowToEnd < 0) {
			break;
		}
	}

	if (!match) {
		throw new Error("No previous voting found.");
	}

	return votingMonthOf(match);
}

export function nextNonCompletedVoting(
	now = Temporal.Now.instant(),
): VotingRange | null {
	for (const season of Seasons.list) {
		const range = seasonToVotingRange(season);

		if (Temporal.Instant.compare(now, range.endsAt) < 0) {
			return range;
		}
	}

	return null;
}

/** The month a voting, its votes and its suggestions go by. */
export function votingMonthOf(range: VotingRange) {
	return range.startsAt
		.toZonedDateTimeISO("UTC")
		.toPlainDate()
		.toPlainYearMonth();
}

/** The voting month as `PlusVote` and `PlusSuggestion` store it, their months counted from 0. */
export function votingMonthColumns(votingMonth: Temporal.PlainYearMonth) {
	return { month: votingMonth.month - 1, year: votingMonth.year };
}

export function seasonToVotingRange(season: Seasons.ListItem): VotingRange {
	const seasonEndsOn = season.ends.toZonedDateTimeISO("UTC").toPlainDate();

	if (seasonEndsOn.dayOfWeek !== SUNDAY) {
		throw new Error("End date is not a Sunday.");
	}

	const endsAt = seasonEndsOn
		.subtract({ weeks: 1 })
		.toZonedDateTime({ timeZone: "UTC", plainTime: "18:00" })
		.toInstant();

	return { startsAt: endsAt.subtract({ hours: 48 }), endsAt };
}

/** Whether votes can be cast; unlike {@link isVotingActive} (which also locks suggesting) always true in local dev. */
export function isVotingOpen() {
	return VOTING_ALWAYS_OPEN || isVotingActive();
}

let votingActiveOverride = false;

/** Tests only: fakes an ongoing voting window for {@link isVotingActive}. */
export function DANGEROUS_setVotingActiveOverride(votingActive: boolean) {
	votingActiveOverride = votingActive;
}

/** Whether {@link DANGEROUS_setVotingActiveOverride} is in effect. */
export function isVotingActiveOverridden() {
	return votingActiveOverride;
}

export function isVotingActive() {
	if (votingActiveOverride) return true;

	const now = Temporal.Now.instant();

	return Seasons.list.some((season) => {
		const { startsAt, endsAt } = seasonToVotingRange(season);

		return (
			Temporal.Instant.compare(now, startsAt) > 0 &&
			Temporal.Instant.compare(now, endsAt) < 0
		);
	});
}
