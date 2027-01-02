import { describe, expect, test } from "vitest";
import * as LeagueScheduling from "./LeagueScheduling";

const HOUR = 60 * 60;
const DAY = 24 * HOUR;
/** Monday 2027-01-25 00:00 UTC; any fixed point works. */
const PLAYABLE_AT = Temporal.Instant.fromEpochMilliseconds(
	1_800_000_000 * 1000,
);

describe("LeagueScheduling.phase", () => {
	const base = {
		hasScheduling: true,
		isOver: false,
		hasBothTeams: true,
		isPlayableAt: PLAYABLE_AT,
		scheduledAt: null,
	};

	test.each([
		{
			why: "no scheduling (not a league or a real-time bracket)",
			args: { ...base, hasScheduling: false, now: PLAYABLE_AT },
			expected: "CLOSED",
		},
		{
			why: "set over",
			args: { ...base, isOver: true, now: PLAYABLE_AT },
			expected: "CLOSED",
		},
		{
			why: "team missing",
			args: { ...base, hasBothTeams: false, now: PLAYABLE_AT },
			expected: "CLOSED",
		},
		{
			why: "more than a day before playable",
			args: { ...base, now: PLAYABLE_AT.subtract({ seconds: DAY + 1 }) },
			expected: "NOT_OPEN",
		},
		{
			why: "a day before playable",
			args: { ...base, now: PLAYABLE_AT.subtract({ seconds: DAY }) },
			expected: "UNSCHEDULED",
		},
		{
			why: "playable and no time",
			args: { ...base, now: PLAYABLE_AT.add({ seconds: HOUR }) },
			expected: "UNSCHEDULED",
		},
		{
			why: "no playable time at all",
			args: {
				...base,
				isPlayableAt: null,
				now: Temporal.Instant.fromEpochMilliseconds(0),
			},
			expected: "UNSCHEDULED",
		},
		{
			why: "time agreed before the round is playable",
			args: {
				...base,
				scheduledAt: PLAYABLE_AT.add({ seconds: HOUR }),
				now: PLAYABLE_AT.subtract({ seconds: 1 }),
			},
			expected: "SCHEDULED_LOCKED",
		},
		{
			why: "time agreed and the round is playable",
			args: {
				...base,
				scheduledAt: PLAYABLE_AT.add({ seconds: HOUR }),
				now: PLAYABLE_AT,
			},
			expected: "SCHEDULED",
		},
		{
			why: "time agreed and no playable time",
			args: {
				...base,
				isPlayableAt: null,
				scheduledAt: PLAYABLE_AT,
				now: Temporal.Instant.fromEpochMilliseconds(0),
			},
			expected: "SCHEDULED",
		},
	])("$why -> $expected", ({ args, expected }) => {
		expect(LeagueScheduling.phase(args)).toBe(expected);
	});
});

describe("LeagueScheduling.phaseOfMatch", () => {
	const match = {
		winnerSide: null,
		opponentOne: { id: 1 },
		opponentTwo: { id: 2 },
		roundIsPlayableAt: PLAYABLE_AT,
		scheduledAt: null,
	};

	test.each([
		{
			why: "open set",
			args: { match, hasScheduling: true, now: PLAYABLE_AT },
			expected: "UNSCHEDULED",
		},
		{
			why: "no scheduling",
			args: { match, hasScheduling: false, now: PLAYABLE_AT },
			expected: "CLOSED",
		},
		{
			why: "winner decided",
			args: {
				match: { ...match, winnerSide: "opponent1" },
				hasScheduling: true,
				now: PLAYABLE_AT,
			},
			expected: "CLOSED",
		},
		{
			why: "team missing",
			args: {
				match: { ...match, opponentTwo: null },
				hasScheduling: true,
				now: PLAYABLE_AT,
			},
			expected: "CLOSED",
		},
		{
			why: "round not open yet",
			args: {
				match,
				hasScheduling: true,
				now: PLAYABLE_AT.subtract({ seconds: DAY + 1 }),
			},
			expected: "NOT_OPEN",
		},
		{
			why: "time agreed",
			args: {
				match: { ...match, scheduledAt: PLAYABLE_AT.add({ seconds: HOUR }) },
				hasScheduling: true,
				now: PLAYABLE_AT,
			},
			expected: "SCHEDULED",
		},
	])("$why -> $expected", ({ args, expected }) => {
		expect(LeagueScheduling.phaseOfMatch(args)).toBe(expected);
	});
});

describe("LeagueScheduling.blocksPlay", () => {
	test.each([
		{ phase: "CLOSED", expected: false },
		{ phase: "NOT_OPEN", expected: true },
		{ phase: "UNSCHEDULED", expected: true },
		{ phase: "SCHEDULED_LOCKED", expected: true },
		{ phase: "SCHEDULED", expected: false },
	] as const)("$phase -> $expected", ({ phase, expected }) => {
		expect(LeagueScheduling.blocksPlay(phase)).toBe(expected);
	});
});

describe("LeagueScheduling.isBoardOpen", () => {
	test.each([
		{ phase: "CLOSED", expected: false },
		{ phase: "NOT_OPEN", expected: false },
		{ phase: "UNSCHEDULED", expected: true },
		{ phase: "SCHEDULED_LOCKED", expected: true },
		{ phase: "SCHEDULED", expected: true },
	] as const)("$phase -> $expected", ({ phase, expected }) => {
		expect(LeagueScheduling.isBoardOpen(phase)).toBe(expected);
	});
});

describe("LeagueScheduling.opensAt", () => {
	test("a day before the round is playable", () => {
		expect(LeagueScheduling.opensAt(PLAYABLE_AT)).toEqual(
			PLAYABLE_AT.subtract({ seconds: DAY }),
		);
	});

	test("right away without a playable time", () => {
		expect(LeagueScheduling.opensAt(null)).toBeNull();
	});
});

describe("LeagueScheduling.playableAtFromDate", () => {
	test("opens at the start of the picked day in UTC+14", () => {
		expect(
			LeagueScheduling.playableAtFromDate(
				Temporal.PlainDate.from("2027-01-25"),
			),
		).toEqual(Temporal.Instant.from("2027-01-24T10:00Z"));
	});
});

describe("LeagueScheduling.playableDate", () => {
	test("gives back the picked day", () => {
		const picked = Temporal.PlainDate.from("2027-01-25");

		expect(
			LeagueScheduling.playableDate(
				LeagueScheduling.playableAtFromDate(picked),
			),
		).toEqual(picked);
	});
});

describe("LeagueScheduling.playableAtsAreAscending", () => {
	test.each([
		{ why: "ascending", playableAts: [DAY, 2 * DAY, 3 * DAY], expected: true },
		{ why: "same day twice", playableAts: [DAY, DAY], expected: true },
		{ why: "descending", playableAts: [2 * DAY, DAY], expected: false },
		{ why: "no times", playableAts: [null, null], expected: true },
		{
			why: "descending past a round without a time",
			playableAts: [2 * DAY, null, DAY],
			expected: false,
		},
	])("$why", ({ playableAts, expected }) => {
		expect(
			LeagueScheduling.playableAtsAreAscending(
				playableAts.map((day) => ({
					section: null,
					isPlayableAt: day
						? Temporal.Instant.fromEpochMilliseconds(day * 1000)
						: null,
				})),
			),
		).toBe(expected);
	});

	test("compares rounds only within their section", () => {
		expect(
			LeagueScheduling.playableAtsAreAscending([
				{
					section: "winners",
					isPlayableAt: Temporal.Instant.fromEpochMilliseconds(2 * DAY * 1000),
				},
				{
					section: "losers",
					isPlayableAt: Temporal.Instant.fromEpochMilliseconds(DAY * 1000),
				},
			]),
		).toBe(true);
	});
});

describe("LeagueScheduling.validateProposals", () => {
	const base = {
		phase: "UNSCHEDULED" as const,
		isPlayableAt: PLAYABLE_AT,
		now: PLAYABLE_AT.subtract({ seconds: HOUR }),
		existingProposedAts: [],
		setByOrganizer: false,
	};

	test.each([
		{
			why: "valid candidate after playable",
			args: { ...base, proposedAts: [PLAYABLE_AT.add({ seconds: HOUR })] },
			expected: null,
		},
		{
			why: "candidate exactly at playable",
			args: { ...base, proposedAts: [PLAYABLE_AT] },
			expected: null,
		},
		{
			why: "board closed by the organizer",
			args: { ...base, setByOrganizer: true, proposedAts: [PLAYABLE_AT] },
			expected: "ORGANIZER_LOCKED",
		},
		{
			why: "scheduling not open yet",
			args: { ...base, phase: "NOT_OPEN" as const, proposedAts: [PLAYABLE_AT] },
			expected: "NOT_OPEN",
		},
		{
			why: "set closed",
			args: { ...base, phase: "CLOSED" as const, proposedAts: [PLAYABLE_AT] },
			expected: "NOT_OPEN",
		},
		{
			why: "rescheduling an agreed set",
			args: {
				...base,
				phase: "SCHEDULED" as const,
				proposedAts: [PLAYABLE_AT],
			},
			expected: null,
		},
		{
			why: "candidate before playable",
			args: { ...base, proposedAts: [PLAYABLE_AT.subtract({ seconds: 1 })] },
			expected: "BEFORE_PLAYABLE",
		},
		{
			why: "candidate in the past without a playable time",
			args: {
				...base,
				isPlayableAt: null,
				now: PLAYABLE_AT,
				proposedAts: [PLAYABLE_AT.subtract({ seconds: 1 })],
			},
			expected: "IN_PAST",
		},
		{
			why: "one bad candidate spoils the batch",
			args: {
				...base,
				proposedAts: [
					PLAYABLE_AT.add({ seconds: HOUR }),
					PLAYABLE_AT.subtract({ seconds: 1 }),
				],
			},
			expected: "BEFORE_PLAYABLE",
		},
		{
			why: "over the cap",
			args: {
				...base,
				proposedAts: Array.from(
					{
						length:
							LeagueScheduling.LEAGUE_SCHEDULING.MAX_OPEN_PROPOSALS_PER_TEAM +
							1,
					},
					(_, i) => PLAYABLE_AT.add({ seconds: (i + 1) * HOUR }),
				),
			},
			expected: "TOO_MANY",
		},
		{
			why: "exactly at the cap",
			args: {
				...base,
				proposedAts: Array.from(
					{
						length:
							LeagueScheduling.LEAGUE_SCHEDULING.MAX_OPEN_PROPOSALS_PER_TEAM,
					},
					(_, i) => PLAYABLE_AT.add({ seconds: (i + 1) * HOUR }),
				),
			},
			expected: null,
		},
		{
			why: "keeping a candidate that has since passed",
			args: {
				...base,
				now: PLAYABLE_AT.add({ seconds: HOUR }),
				existingProposedAts: [PLAYABLE_AT],
				proposedAts: [PLAYABLE_AT, PLAYABLE_AT.add({ seconds: 2 * HOUR })],
			},
			expected: null,
		},
		{
			why: "clearing every candidate",
			args: { ...base, existingProposedAts: [PLAYABLE_AT], proposedAts: [] },
			expected: null,
		},
	])("$why -> $expected", ({ args, expected }) => {
		expect(LeagueScheduling.validateProposals(args)).toBe(expected);
	});
});

describe("LeagueScheduling.isAcceptableProposal", () => {
	test("a candidate that passed can't be picked", () => {
		expect(
			LeagueScheduling.isAcceptableProposal({
				proposedAt: PLAYABLE_AT,
				now: PLAYABLE_AT,
			}),
		).toBe(false);
		expect(
			LeagueScheduling.isAcceptableProposal({
				proposedAt: PLAYABLE_AT.add({ seconds: 1 }),
				now: PLAYABLE_AT,
			}),
		).toBe(true);
	});
});

describe("LeagueScheduling.shouldAnnounceProposals", () => {
	const TEAM_MEMBER_ID = 1;
	const OPPONENT_ID = 2;
	const ownAnnouncement = {
		type: "LEAGUE_TIMES_PROPOSED",
		authorUserId: TEAM_MEMBER_ID,
		createdAt: PLAYABLE_AT,
	};

	test.each([
		{
			why: "empty room",
			latestMessage: undefined,
			now: PLAYABLE_AT,
			expected: true,
		},
		{
			why: "someone spoke since the last announcement",
			latestMessage: {
				...ownAnnouncement,
				type: null,
				authorUserId: OPPONENT_ID,
			},
			now: PLAYABLE_AT,
			expected: true,
		},
		{
			why: "latest announcement is the other team's",
			latestMessage: { ...ownAnnouncement, authorUserId: OPPONENT_ID },
			now: PLAYABLE_AT,
			expected: true,
		},
		{
			why: "own team announced moments ago",
			latestMessage: ownAnnouncement,
			now: PLAYABLE_AT.add({ seconds: 60 }),
			expected: false,
		},
		{
			why: "own team's announcement is an hour old",
			latestMessage: ownAnnouncement,
			now: PLAYABLE_AT.add({ seconds: HOUR }),
			expected: true,
		},
	])("$why -> $expected", ({ latestMessage, now, expected }) => {
		expect(
			LeagueScheduling.shouldAnnounceProposals({
				latestMessage,
				teamMemberUserIds: [TEAM_MEMBER_ID],
				now,
			}),
		).toBe(expected);
	});
});

describe("LeagueScheduling.isLive", () => {
	const scheduledAt = PLAYABLE_AT.add({ seconds: 20 * HOUR });

	test.each([
		{
			why: "31 minutes before",
			now: scheduledAt.subtract({ seconds: 31 * 60 }),
			expected: false,
		},
		{
			why: "30 minutes before",
			now: scheduledAt.subtract({ seconds: 30 * 60 }),
			expected: true,
		},
		{ why: "at the time", now: scheduledAt, expected: true },
		{
			why: "59 minutes after",
			now: scheduledAt.add({ seconds: 59 * 60 }),
			expected: true,
		},
		{
			why: "an hour after",
			now: scheduledAt.add({ seconds: HOUR }),
			expected: false,
		},
	])("$why -> $expected", ({ now, expected }) => {
		expect(
			LeagueScheduling.isLive({ scheduledAt, hasWinner: false, now }),
		).toBe(expected);
	});

	test("a decided set is not live", () => {
		expect(
			LeagueScheduling.isLive({
				scheduledAt,
				hasWinner: true,
				now: scheduledAt,
			}),
		).toBe(false);
	});
});

describe("LeagueScheduling.availabilityWindow", () => {
	test("from playable to the next round while the round is ahead", () => {
		expect(
			LeagueScheduling.availabilityWindow({
				now: PLAYABLE_AT.subtract({ seconds: HOUR }),
				isPlayableAt: PLAYABLE_AT,
				nextIsPlayableAt: PLAYABLE_AT.add({ seconds: 7 * DAY }),
			}),
		).toEqual({
			startsAt: PLAYABLE_AT,
			endsAt: PLAYABLE_AT.add({ seconds: 7 * DAY }),
		});
	});

	test("from now once the round is playable", () => {
		expect(
			LeagueScheduling.availabilityWindow({
				now: PLAYABLE_AT.add({ seconds: DAY }),
				isPlayableAt: PLAYABLE_AT,
				nextIsPlayableAt: PLAYABLE_AT.add({ seconds: 7 * DAY }),
			}),
		).toEqual({
			startsAt: PLAYABLE_AT.add({ seconds: DAY }),
			endsAt: PLAYABLE_AT.add({ seconds: 7 * DAY }),
		});
	});

	test("a week without a next round", () => {
		expect(
			LeagueScheduling.availabilityWindow({
				now: PLAYABLE_AT,
				isPlayableAt: PLAYABLE_AT,
				nextIsPlayableAt: null,
			}),
		).toEqual({
			startsAt: PLAYABLE_AT,
			endsAt: PLAYABLE_AT.add({ seconds: 7 * DAY }),
		});
	});

	test("a week when the next round already opened", () => {
		expect(
			LeagueScheduling.availabilityWindow({
				now: PLAYABLE_AT.add({ seconds: 8 * DAY }),
				isPlayableAt: PLAYABLE_AT,
				nextIsPlayableAt: PLAYABLE_AT.add({ seconds: 7 * DAY }),
			}),
		).toEqual({
			startsAt: PLAYABLE_AT.add({ seconds: 8 * DAY }),
			endsAt: PLAYABLE_AT.add({ seconds: 15 * DAY }),
		});
	});

	test("a week from now without any playable time", () => {
		expect(
			LeagueScheduling.availabilityWindow({
				now: PLAYABLE_AT,
				isPlayableAt: null,
				nextIsPlayableAt: null,
			}),
		).toEqual({
			startsAt: PLAYABLE_AT,
			endsAt: PLAYABLE_AT.add({ seconds: 7 * DAY }),
		});
	});
});
