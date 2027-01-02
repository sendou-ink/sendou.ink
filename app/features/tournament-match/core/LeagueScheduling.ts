import type { TimeRange } from "~/features/availability/availability-types";
import { latest } from "~/utils/dates";

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;

export const LEAGUE_SCHEDULING = {
	/** Teams can put candidate times up this long before the round becomes playable. */
	OPENS_BEFORE_PLAYABLE_SECONDS: DAY_SECONDS,
	/** Sanity cap on a team's open candidates per set. */
	MAX_OPEN_PROPOSALS_PER_TEAM: 6,
	/** How long before the agreed time a set counts as live while a member streams. */
	LIVE_BEFORE_SECONDS: HOUR_SECONDS / 2,
	/** How long after the agreed time a set without a winner still counts as live. */
	LIVE_AFTER_SECONDS: HOUR_SECONDS,
	/** Length of the busy block a scheduled set puts on its players' schedules. */
	SET_DURATION_SECONDS: HOUR_SECONDS,
	/** Availability is shown until the next round opens, or this long when there is no next round. */
	DEFAULT_WINDOW_SECONDS: 7 * DAY_SECONDS,
	/** The "starting soon" notification goes out this long before the agreed time. */
	STARTING_SOON_SECONDS: HOUR_SECONDS,
	/** A round's playable date starts in the earliest time zone (UTC+14), so it is playable wherever that date has begun. */
	EARLIEST_TIME_ZONE: "+14:00",
	/** A team updating its candidates within this long of its last chat announcement, with nothing said since, is not announced again. */
	PROPOSALS_ANNOUNCEMENT_COOLDOWN_SECONDS: HOUR_SECONDS,
} as const;

/**
 * `CLOSED` = nothing to schedule (no scheduling in the bracket, over, or a team missing), `NOT_OPEN` = the board opens
 * later, `UNSCHEDULED` = the teams are agreeing on a time, `SCHEDULED_LOCKED` = a time is agreed but the
 * round is not playable yet, `SCHEDULED` = agreed and playable.
 */
export type Phase =
	| "CLOSED"
	| "NOT_OPEN"
	| "UNSCHEDULED"
	| "SCHEDULED_LOCKED"
	| "SCHEDULED";

export type ProposalError =
	| "NOT_OPEN"
	| "BEFORE_PLAYABLE"
	| "IN_PAST"
	| "TOO_MANY"
	| "ORGANIZER_LOCKED";

/** Which point of the scheduling flow the set is at. */
export function phase({
	hasScheduling,
	isOver,
	hasBothTeams,
	isPlayableAt,
	scheduledAt,
	now,
}: {
	/** False outside leagues and in a league's real-time brackets. */
	hasScheduling: boolean;
	isOver: boolean;
	hasBothTeams: boolean;
	isPlayableAt: Temporal.Instant | null;
	scheduledAt: Temporal.Instant | null;
	now: Temporal.Instant;
}): Phase {
	if (!hasScheduling || isOver || !hasBothTeams) return "CLOSED";

	const isPlayable =
		isPlayableAt === null || Temporal.Instant.compare(now, isPlayableAt) >= 0;

	if (scheduledAt !== null) {
		return isPlayable ? "SCHEDULED" : "SCHEDULED_LOCKED";
	}

	const boardOpensAt = opensAt(isPlayableAt);
	if (boardOpensAt && Temporal.Instant.compare(now, boardOpensAt) < 0)
		return "NOT_OPEN";

	return "UNSCHEDULED";
}

export function phaseOfMatch({
	match,
	hasScheduling,
	now,
}: {
	match: {
		winnerSide: string | null;
		opponentOne: { id?: number | null } | null;
		opponentTwo: { id?: number | null } | null;
		roundIsPlayableAt: Temporal.Instant | null;
		scheduledAt: Temporal.Instant | null;
	};
	/** False outside leagues and in a league's real-time brackets. */
	hasScheduling: boolean;
	now: Temporal.Instant;
}): Phase {
	return phase({
		hasScheduling,
		isOver: Boolean(match.winnerSide),
		hasBothTeams: Boolean(match.opponentOne?.id && match.opponentTwo?.id),
		isPlayableAt: match.roundIsPlayableAt,
		scheduledAt: match.scheduledAt,
		now,
	});
}

/** Whether the set can't be played in `currentPhase`: a league set is played once a time is agreed and its round is playable. */
export function blocksPlay(currentPhase: Phase) {
	return currentPhase !== "CLOSED" && currentPhase !== "SCHEDULED";
}

export function isBoardOpen(currentPhase: Phase) {
	return currentPhase !== "CLOSED" && currentPhase !== "NOT_OPEN";
}

/** When teams can start putting times on the board: a day before the round is playable, `null` (right away) without a playable time. */
export function opensAt(isPlayableAt: Temporal.Instant | null) {
	if (isPlayableAt === null) return null;

	return isPlayableAt.subtract({
		seconds: LEAGUE_SCHEDULING.OPENS_BEFORE_PLAYABLE_SECONDS,
	});
}

/** When a round picked to be playable on `date` opens: the start of that day in UTC+14. */
export function playableAtFromDate(date: Temporal.PlainDate) {
	return date.toZonedDateTime(LEAGUE_SCHEDULING.EARLIEST_TIME_ZONE).toInstant();
}

/** The day a round is playable from, as the organizer picked it. */
export function playableDate(isPlayableAt: Temporal.Instant) {
	return isPlayableAt
		.toZonedDateTimeISO(LEAGUE_SCHEDULING.EARLIEST_TIME_ZONE)
		.toPlainDate();
}

/** Whether no round becomes playable before an earlier round of its section; rounds in play order, those without a time skipped. */
export function playableAtsAreAscending(
	rounds: Array<{
		section?: string | null;
		isPlayableAt?: Temporal.Instant | null;
	}>,
) {
	const latestBySection = new Map<string | null, Temporal.Instant>();

	for (const round of rounds) {
		if (!round.isPlayableAt) continue;

		const section = round.section ?? null;
		const previous = latestBySection.get(section);
		if (previous && Temporal.Instant.compare(round.isPlayableAt, previous) < 0)
			return false;

		latestBySection.set(section, round.isPlayableAt);
	}

	return true;
}

/** Whether a team may replace its candidate times with `proposedAts` now, and if not, why; times it already has up are not rechecked. */
export function validateProposals({
	proposedAts,
	existingProposedAts,
	phase: currentPhase,
	isPlayableAt,
	now,
	setByOrganizer,
}: {
	/** The team's full new set of candidates. */
	proposedAts: Array<Temporal.Instant>;
	/** The team's candidates currently on the board. */
	existingProposedAts: Array<Temporal.Instant>;
	phase: Phase;
	isPlayableAt: Temporal.Instant | null;
	now: Temporal.Instant;
	setByOrganizer: boolean;
}): ProposalError | null {
	if (setByOrganizer) return "ORGANIZER_LOCKED";
	if (!isBoardOpen(currentPhase)) return "NOT_OPEN";
	if (proposedAts.length > LEAGUE_SCHEDULING.MAX_OPEN_PROPOSALS_PER_TEAM) {
		return "TOO_MANY";
	}

	const added = proposedAts.filter(
		(proposedAt) =>
			!existingProposedAts.some((existing) => existing.equals(proposedAt)),
	);
	if (
		added.some((proposedAt) => Temporal.Instant.compare(proposedAt, now) <= 0)
	)
		return "IN_PAST";
	if (
		isPlayableAt !== null &&
		added.some(
			(proposedAt) => Temporal.Instant.compare(proposedAt, isPlayableAt) < 0,
		)
	) {
		return "BEFORE_PLAYABLE";
	}

	return null;
}

/** Whether a team putting up new candidate times gets a chat line. Not when the room's latest message already announces the same team's times recently, so repeated updates can't flood the chat. */
export function shouldAnnounceProposals({
	latestMessage,
	teamMemberUserIds,
	now,
}: {
	latestMessage:
		| {
				type: string | null;
				authorUserId: number | null;
				createdAt: Temporal.Instant;
		  }
		| undefined;
	teamMemberUserIds: Array<number>;
	now: Temporal.Instant;
}) {
	if (latestMessage?.type !== "LEAGUE_TIMES_PROPOSED") {
		return true;
	}
	if (
		latestMessage.authorUserId === null ||
		!teamMemberUserIds.includes(latestMessage.authorUserId)
	) {
		return true;
	}

	return (
		latestMessage.createdAt.until(now).total("seconds") >=
		LEAGUE_SCHEDULING.PROPOSALS_ANNOUNCEMENT_COOLDOWN_SECONDS
	);
}

/** Whether a candidate time can still be picked: it has to be ahead. */
export function isAcceptableProposal({
	proposedAt,
	now,
}: {
	proposedAt: Temporal.Instant;
	now: Temporal.Instant;
}) {
	return Temporal.Instant.compare(proposedAt, now) > 0;
}

/** The span around the agreed time in which the set counts as live while somebody streams it. */
export function liveWindow(scheduledAt: Temporal.Instant): TimeRange {
	return {
		startsAt: scheduledAt.subtract({
			seconds: LEAGUE_SCHEDULING.LIVE_BEFORE_SECONDS,
		}),
		endsAt: scheduledAt.add({ seconds: LEAGUE_SCHEDULING.LIVE_AFTER_SECONDS }),
	};
}

export function isLive({
	scheduledAt,
	hasWinner,
	now,
}: {
	scheduledAt: Temporal.Instant;
	hasWinner: boolean;
	now: Temporal.Instant;
}) {
	if (hasWinner) return false;

	const { startsAt, endsAt } = liveWindow(scheduledAt);

	return (
		Temporal.Instant.compare(now, startsAt) >= 0 &&
		Temporal.Instant.compare(now, endsAt) < 0
	);
}

/** The span a scheduled set blocks on its players' schedules. */
export function busyBlock(scheduledAt: Temporal.Instant): TimeRange {
	return {
		startsAt: scheduledAt,
		endsAt: scheduledAt.add({
			seconds: LEAGUE_SCHEDULING.SET_DURATION_SECONDS,
		}),
	};
}

/**
 * The span the availability panel covers: from the round becoming playable (or now, once it is) to
 * the next round becoming playable, a week when there is no next round or it opens no later.
 */
export function availabilityWindow({
	now,
	isPlayableAt,
	nextIsPlayableAt,
}: {
	now: Temporal.Instant;
	isPlayableAt: Temporal.Instant | null;
	nextIsPlayableAt: Temporal.Instant | null;
}): TimeRange {
	const startsAt = latest(now, isPlayableAt ?? now);
	const endsAt =
		nextIsPlayableAt !== null &&
		Temporal.Instant.compare(nextIsPlayableAt, startsAt) > 0
			? nextIsPlayableAt
			: startsAt.add({ seconds: LEAGUE_SCHEDULING.DEFAULT_WINDOW_SECONDS });

	return { startsAt, endsAt };
}
