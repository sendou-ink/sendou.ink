import { describe, expect, test } from "vitest";
import * as StreamQueue from "./StreamQueue";

const channel = { platform: "TWITCH" as const, account: "sendouink" };

describe("StreamQueue.entryStatus", () => {
	test.each([
		{
			why: "no match",
			entry: { isHeld: false, isOnStream: false },
			match: null,
			isLan: false,
			expected: "FLAGGED",
		},
		{
			why: "finished off stream",
			entry: { isHeld: false, isOnStream: false },
			match: { status: "COMPLETED", hasScore: true },
			isLan: false,
			expected: "FLAGGED",
		},
		{
			why: "finished on stream",
			entry: { isHeld: false, isOnStream: true },
			match: { status: "COMPLETED", hasScore: true },
			isLan: false,
			expected: "FINISHED",
		},
		{
			why: "teams not known, held",
			entry: { isHeld: true, isOnStream: false },
			match: { status: "PENDING", hasScore: false },
			isLan: false,
			expected: "WAITING_FOR_TEAMS",
		},
		{
			why: "playable and held",
			entry: { isHeld: true, isOnStream: false },
			match: { status: "STARTED", hasScore: false },
			isLan: false,
			expected: "HELD",
		},
		{
			why: "playable and held in a LAN",
			entry: { isHeld: true, isOnStream: false },
			match: { status: "STARTED", hasScore: false },
			isLan: true,
			expected: "PLAYABLE",
		},
		{
			why: "playable",
			entry: { isHeld: false, isOnStream: false },
			match: { status: "STARTED", hasScore: false },
			isLan: false,
			expected: "PLAYABLE",
		},
		{
			why: "a game reported while held",
			entry: { isHeld: true, isOnStream: false },
			match: { status: "STARTED", hasScore: true },
			isLan: false,
			expected: "IN_PROGRESS",
		},
	] as const)("$why: $expected", ({ entry, match, isLan, expected }) => {
		expect(StreamQueue.entryStatus({ entry, match, isLan })).toBe(expected);
	});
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

describe("StreamQueue.historyWith", () => {
	test("appends the match", () => {
		expect(
			StreamQueue.historyWith(null, { matchId: 1, channel, timestamp: 100 }),
		).toEqual({
			castedMatchHistory: [{ ...channel, matchId: 1, timestamp: 100 }],
		});
	});

	test("replaces an earlier entry of the same match", () => {
		const current = {
			castedMatchHistory: [
				{
					platform: "TWITCH" as const,
					account: "other",
					matchId: 1,
					timestamp: 50,
				},
				{ ...channel, matchId: 2, timestamp: 60 },
			],
		};

		expect(
			StreamQueue.historyWith(current, { matchId: 1, channel, timestamp: 100 }),
		).toEqual({
			castedMatchHistory: [
				{ ...channel, matchId: 2, timestamp: 60 },
				{ ...channel, matchId: 1, timestamp: 100 },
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
		teamOneId: null,
		teamTwoId: null,
		isHeld: false,
		isOnStream: false,
		status: "PLAYABLE",
		...args,
	};
}
