import { describe, expect, test } from "vitest";
import type { MatchStatus } from "~/features/tournament-bracket/core/engine/status";
import * as StreamQueue from "./StreamQueue";

const channel = { platform: "TWITCH" as const, account: "sendouink" };

const PAIR = { bracketIdx: 0, roundNumber: 1, teamOneId: 1, teamTwoId: 2 };

const entryOf = (
	overrides: Partial<Parameters<typeof StreamQueue.entryStatus>[0]["entry"]>,
) => ({
	isHeld: false,
	isOnStream: false,
	bracketIdx: null,
	roundNumber: null,
	teamOneId: null,
	teamTwoId: null,
	...overrides,
});

const matchOf = (
	status: MatchStatus,
	{
		hasScore = false,
		teamIds = [1, 2],
		willNotBePlayed = false,
	}: {
		hasScore?: boolean;
		teamIds?: [number | null, number | null];
		willNotBePlayed?: boolean;
	},
) => ({ status, hasScore, teamIds, willNotBePlayed });

describe("StreamQueue.entryStatus", () => {
	test.each([
		{
			why: "no match",
			entry: entryOf({}),
			match: null,
			isLan: false,
			expected: "FLAGGED",
		},
		{
			why: "finished off stream",
			entry: entryOf({}),
			match: matchOf("COMPLETED", { hasScore: true }),
			isLan: false,
			expected: "FLAGGED",
		},
		{
			why: "finished on stream",
			entry: entryOf({ isOnStream: true }),
			match: matchOf("COMPLETED", { hasScore: true }),
			isLan: false,
			expected: "FINISHED",
		},
		{
			why: "teams not known, held",
			entry: entryOf({ isHeld: true }),
			match: matchOf("PENDING", { hasScore: false }),
			isLan: false,
			expected: "WAITING_FOR_TEAMS",
		},
		{
			why: "playable and held",
			entry: entryOf({ isHeld: true }),
			match: matchOf("STARTED", { hasScore: false }),
			isLan: false,
			expected: "HELD",
		},
		{
			why: "playable and held in a LAN",
			entry: entryOf({ isHeld: true }),
			match: matchOf("STARTED", { hasScore: false }),
			isLan: true,
			expected: "PLAYABLE",
		},
		{
			why: "playable",
			entry: entryOf({}),
			match: matchOf("STARTED", { hasScore: false }),
			isLan: false,
			expected: "PLAYABLE",
		},
		{
			why: "a game reported while held",
			entry: entryOf({ isHeld: true }),
			match: matchOf("STARTED", { hasScore: true }),
			isLan: false,
			expected: "IN_PROGRESS",
		},
		{
			why: "a pair not created yet",
			entry: entryOf({ ...PAIR }),
			match: null,
			isLan: false,
			expected: "NOT_STARTED",
		},
		{
			why: "a pair's match with its teams in the other order",
			entry: entryOf({ ...PAIR }),
			match: matchOf("STARTED", { teamIds: [2, 1] }),
			isLan: false,
			expected: "PLAYABLE",
		},
		{
			why: "a pair's match that lost a team",
			entry: entryOf({ ...PAIR, isHeld: true }),
			match: matchOf("PENDING", { teamIds: [1, null] }),
			isLan: false,
			expected: "FLAGGED",
		},
		{
			why: "a pair's match with another team",
			entry: entryOf({ ...PAIR }),
			match: matchOf("STARTED", { teamIds: [1, 3] }),
			isLan: false,
			expected: "FLAGGED",
		},
		{
			why: "teams of a match queued without a pair change",
			entry: entryOf({}),
			match: matchOf("STARTED", { teamIds: [1, 3] }),
			isLan: false,
			expected: "PLAYABLE",
		},
		{
			why: "a bracket reset that won't be played, held",
			entry: entryOf({ isHeld: true }),
			match: matchOf("PENDING", {
				teamIds: [null, null],
				willNotBePlayed: true,
			}),
			isLan: false,
			expected: "FLAGGED",
		},
		{
			why: "a bracket reset that won't be played, on stream",
			entry: entryOf({ isOnStream: true }),
			match: matchOf("PENDING", {
				teamIds: [null, null],
				willNotBePlayed: true,
			}),
			isLan: true,
			expected: "FLAGGED",
		},
	] as const)("$why: $expected", ({ entry, match, isLan, expected }) => {
		expect(StreamQueue.entryStatus({ entry, match, isLan })).toBe(expected);
	});
});

describe("StreamQueue.pairOf", () => {
	test("is the bracket, round and teams the entry was queued as", () => {
		expect(StreamQueue.pairOf(entryOf({ ...PAIR }))).toEqual(PAIR);
	});

	test.each(["bracketIdx", "roundNumber", "teamOneId", "teamTwoId"] as const)(
		"is no pair with only %s missing",
		(field) => {
			expect(
				StreamQueue.pairOf(entryOf({ ...PAIR, [field]: null })),
			).toBeNull();
		},
	);
});

describe("StreamQueue.pairKey", () => {
	test("is the same for the teams in either order", () => {
		expect(StreamQueue.pairKey({ ...PAIR, teamOneId: 2, teamTwoId: 1 })).toBe(
			StreamQueue.pairKey(PAIR),
		);
	});

	test("differs for the same teams in another round", () => {
		expect(StreamQueue.pairKey({ ...PAIR, roundNumber: 2 })).not.toBe(
			StreamQueue.pairKey(PAIR),
		);
	});
});

describe("StreamQueue.holdsMatch", () => {
	test.each([
		{ isHeld: true, status: "HELD", expected: true },
		{ isHeld: true, status: "WAITING_FOR_TEAMS", expected: true },
		{ isHeld: true, status: "FLAGGED", expected: false },
		{ isHeld: false, status: "PLAYABLE", expected: false },
	] as const)(
		"held $isHeld, $status: $expected",
		({ isHeld, status, expected }) => {
			expect(
				StreamQueue.holdsMatch(queueEntry({ id: 1, isHeld, status })),
			).toBe(expected);
		},
	);
});

describe("StreamQueue.isHeldWhenQueued", () => {
	test.each([
		{ matchStatus: "PENDING", isLan: false, expected: true },
		{ matchStatus: "STARTED", isLan: false, expected: false },
		{ matchStatus: "PENDING", isLan: true, expected: false },
	] as const)(
		"$matchStatus, LAN: $isLan",
		({ matchStatus, isLan, expected }) => {
			expect(StreamQueue.isHeldWhenQueued({ matchStatus, isLan })).toBe(
				expected,
			);
		},
	);
});

describe("StreamQueue.nextEntry", () => {
	test("skips the on-stream entry, flagged ones and unresolved pairs", () => {
		const entries = [
			queueEntry({ id: 1, isOnStream: true }),
			queueEntry({ id: 2, status: "FLAGGED" }),
			queueEntry({ id: 3, matchId: null }),
			queueEntry({ id: 4, status: "WAITING_FOR_TEAMS" }),
			queueEntry({ id: 5 }),
		];

		expect(StreamQueue.nextEntry(entries)?.id).toBe(4);
	});

	test("none when only the on-stream entry is left", () => {
		expect(
			StreamQueue.nextEntry([queueEntry({ id: 1, isOnStream: true })]),
		).toBeUndefined();
	});
});

describe("StreamQueue.stationEntry", () => {
	test.each([
		{ status: "PLAYABLE", expectedId: 2 },
		{ status: "IN_PROGRESS", expectedId: 2 },
		{ status: "WAITING_FOR_TEAMS", expectedId: 3 },
		{ status: "FINISHED", expectedId: 3 },
		{ status: "FLAGGED", expectedId: 3 },
	] as const)(
		"on-stream match $status: entry $expectedId",
		({ status, expectedId }) => {
			expect(
				StreamQueue.stationEntry([
					queueEntry({ id: 1, status: "WAITING_FOR_TEAMS" }),
					queueEntry({ id: 2, isOnStream: true, status }),
					queueEntry({ id: 3, status: "PLAYABLE" }),
					queueEntry({ id: 4, status: "IN_PROGRESS" }),
				])?.id,
			).toBe(expectedId);
		},
	);

	test.each([
		{ why: "an empty queue", entries: [] },
		{
			why: "no match that can be played",
			entries: [
				queueEntry({ id: 1, isOnStream: true, status: "FINISHED" }),
				queueEntry({ id: 2, status: "WAITING_FOR_TEAMS" }),
				queueEntry({ id: 3, status: "NOT_STARTED", matchId: null }),
				queueEntry({ id: 4, status: "FLAGGED" }),
			],
		},
	])("none with $why", ({ entries }) => {
		expect(StreamQueue.stationEntry(entries)).toBeUndefined();
	});
});

describe("StreamQueue.isPublic", () => {
	test.each([
		{ why: "a queued match", entry: { status: "PLAYABLE" }, expected: true },
		{
			why: "the on-stream match",
			entry: { status: "IN_PROGRESS", isOnStream: true },
			expected: true,
		},
		{
			why: "a match finished on stream",
			entry: { status: "FINISHED", isOnStream: true },
			expected: true,
		},
		{ why: "a flagged entry", entry: { status: "FLAGGED" }, expected: false },
		{
			why: "a pair not created yet",
			entry: { status: "NOT_STARTED", matchId: null },
			expected: false,
		},
	] as const)("$why: $expected", ({ entry, expected }) => {
		expect(StreamQueue.isPublic(queueEntry({ id: 1, ...entry }))).toBe(
			expected,
		);
	});
});

describe("StreamQueue.historyWith", () => {
	test("appends the match", () => {
		expect(
			StreamQueue.historyWith(null, {
				matchId: 1,
				channel,
				timestamp: Temporal.Instant.fromEpochMilliseconds(100 * 1000),
			}),
		).toEqual({
			castedMatchHistory: [
				{
					...channel,
					matchId: 1,
					timestamp: Temporal.Instant.fromEpochMilliseconds(100 * 1000),
				},
			],
		});
	});

	test("replaces an earlier entry of the same match", () => {
		const current = {
			castedMatchHistory: [
				{
					platform: "TWITCH" as const,
					account: "other",
					matchId: 1,
					timestamp: Temporal.Instant.fromEpochMilliseconds(50 * 1000),
				},
				{
					...channel,
					matchId: 2,
					timestamp: Temporal.Instant.fromEpochMilliseconds(60 * 1000),
				},
			],
		};

		expect(
			StreamQueue.historyWith(current, {
				matchId: 1,
				channel,
				timestamp: Temporal.Instant.fromEpochMilliseconds(100 * 1000),
			}),
		).toEqual({
			castedMatchHistory: [
				{
					...channel,
					matchId: 2,
					timestamp: Temporal.Instant.fromEpochMilliseconds(60 * 1000),
				},
				{
					...channel,
					matchId: 1,
					timestamp: Temporal.Instant.fromEpochMilliseconds(100 * 1000),
				},
			],
		});
	});
});

function queueEntry(
	args: Partial<StreamQueue.StreamQueueEntryWithStatus> & { id: number },
): StreamQueue.StreamQueueEntryWithStatus {
	return {
		...channel,
		matchId: args.id,
		bracketIdx: null,
		roundNumber: null,
		teamOneId: null,
		teamTwoId: null,
		isHeld: false,
		isOnStream: false,
		status: "PLAYABLE",
		...args,
	};
}
