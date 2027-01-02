import { describe, expect, test } from "vitest";
import type { LobbyParticipantStatus } from "../lobbies-constants";
import * as LobbyTransition from "./LobbyTransition";
import { setOf } from "./tests/fixtures";

const STARTS_AT = Temporal.Instant.from("2026-06-01T18:00:00Z");

type Participant = LobbyTransition.ProgressionState["participants"][number];

function participants(
	count: number,
	overrides: Partial<Participant> = {},
	firstId = 1,
): Participant[] {
	return Array.from({ length: count }, (_, i) => ({
		userId: firstId + i,
		status: "CHECKED_IN" as LobbyParticipantStatus,
		joinedAt: Temporal.Instant.fromEpochMilliseconds((firstId + i) * 1000),
		isDroppingAfterSet: false,
		isSittingOut: false,
		...overrides,
	}));
}

function state(
	overrides: {
		lobby?: Partial<LobbyTransition.ProgressionState["lobby"]>;
		participants?: Participant[];
		latestSet?: LobbyTransition.ProgressionState["latestSet"];
		readyChecks?: LobbyTransition.ProgressionState["readyChecks"];
	} = {},
): LobbyTransition.ProgressionState {
	return {
		lobby: {
			hostUserId: 1,
			startsAt: STARTS_AT,
			roomSize: 10,
			pendingSince: null,
			endedAt: null,
			checkInOpenedAt: STARTS_AT.subtract({ minutes: 10 }),
			...overrides.lobby,
		},
		participants: overrides.participants ?? participants(8),
		latestSet: overrides.latestSet ?? null,
		readyChecks: overrides.readyChecks ?? [],
	};
}

const playingSet = () => ({
	...setOf(),
	lastActivityAt: STARTS_AT,
});
const finishedSet = () => ({
	...setOf({ winners: ["ALPHA", "ALPHA"], confirmed: true }),
	lastActivityAt: STARTS_AT,
});

const inRoom = (count: number, firstId = 1) =>
	participants(count, { status: "IN_ROOM" }, firstId);

describe("LobbyTransition.next", () => {
	test("nothing to do before the start when everyone has a spot", () => {
		expect(
			LobbyTransition.next(state(), STARTS_AT.subtract({ seconds: 1 })),
		).toBeNull();
	});

	test("opens check-in once 8 have signed up, 10 minutes before the start", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { checkInOpenedAt: null },
				participants: participants(8, { status: "REGISTERED" }),
			}),
			STARTS_AT.subtract({ minutes: 10 }),
		);

		expect(result).toEqual({ type: "OPEN_CHECK_IN" });
	});

	test("opens check-in after the start once the 8th signs up", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { checkInOpenedAt: null },
				participants: participants(8, { status: "REGISTERED" }),
			}),
			STARTS_AT.add({ minutes: 30 }),
		);

		expect(result).toEqual({ type: "OPEN_CHECK_IN" });
	});

	test("check-in stays closed with 8 signed up earlier than 10 minutes before the start", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { checkInOpenedAt: null },
				participants: participants(8, { status: "REGISTERED" }),
			}),
			STARTS_AT.subtract({ minutes: 11 }),
		);

		expect(result).toBeNull();
	});

	test("check-in stays closed after the start with 7 signed up", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { checkInOpenedAt: null, pendingSince: STARTS_AT },
				participants: participants(7, { status: "REGISTERED" }),
			}),
			STARTS_AT.add({ minutes: 30 }),
		);

		expect(result).toBeNull();
	});

	test("promotes the waitlisted when spots free up before the start", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { roomSize: 9 },
				participants: [
					...participants(8, { status: "REGISTERED" }),
					...participants(2, { status: "WAITLISTED" }, 9),
				],
			}),
			STARTS_AT.subtract({ seconds: 1 }),
		);

		expect(result).toEqual({ type: "PROMOTE", userIds: [9] });
	});

	test("starts with 8 checked in", () => {
		const result = LobbyTransition.next(state(), STARTS_AT);

		expect(result).toEqual({
			type: "START",
			userIds: [1, 2, 3, 4, 5, 6, 7, 8],
		});
	});

	test("removes those with a spot who didn't check in before starting", () => {
		const result = LobbyTransition.next(
			state({
				participants: [
					...participants(8),
					...participants(1, { status: "REGISTERED" }, 9),
					...participants(1, { status: "WAITLISTED" }, 10),
				],
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "REMOVE", userIds: [9] });
	});

	test("starts with the waitlisted left on the waitlist", () => {
		const result = LobbyTransition.next(
			state({
				participants: [
					...participants(8),
					...participants(1, { status: "WAITLISTED" }, 9),
				],
			}),
			STARTS_AT,
		);

		expect(result).toEqual({
			type: "START",
			userIds: [1, 2, 3, 4, 5, 6, 7, 8],
		});
	});

	test("starts with as many checked in as fit the room", () => {
		const result = LobbyTransition.next(
			state({ lobby: { roomSize: 9 }, participants: participants(10) }),
			STARTS_AT,
		);

		expect(result).toEqual({
			type: "START",
			userIds: [1, 2, 3, 4, 5, 6, 7, 8, 9],
		});
	});

	test("stays pending with 7 checked in", () => {
		const result = LobbyTransition.next(
			state({ participants: participants(7) }),
			STARTS_AT,
		);

		expect(result).toEqual({
			type: "SET_PENDING_SINCE",
			pendingSince: STARTS_AT,
		});
	});

	test("closes 2 hours pending", () => {
		const result = LobbyTransition.next(
			state({
				participants: participants(7),
				lobby: { pendingSince: STARTS_AT },
			}),
			STARTS_AT.add({ minutes: 120 }),
		);

		expect(result).toEqual({ type: "END" });
	});

	test("closes 2 hours after the latest report", () => {
		const result = LobbyTransition.next(
			state({ participants: inRoom(8), latestSet: playingSet() }),
			STARTS_AT.add({ minutes: 120 }),
		);

		expect(result).toEqual({ type: "END" });
	});

	test.each([
		{ why: "ends once everyone has left", now: STARTS_AT, type: "END" },
		{
			why: "deletes once everyone has left before the start",
			now: STARTS_AT.subtract({ seconds: 1 }),
			type: "DELETE",
		},
	])("$why", ({ now, type }) => {
		expect(LobbyTransition.next(state({ participants: [] }), now)).toEqual({
			type,
		});
	});

	test("passes the host to the longest-tenured participant", () => {
		const result = LobbyTransition.next(
			state({ lobby: { hostUserId: 99 } }),
			STARTS_AT.subtract({ seconds: 1 }),
		);

		expect(result).toEqual({ type: "TRANSFER_HOST", userId: 1 });
	});

	test("starts the first set once the room is filled", () => {
		const result = LobbyTransition.next(
			state({ participants: inRoom(8) }),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "START_SET" });
	});

	test("nothing to do while a set is played", () => {
		const result = LobbyTransition.next(
			state({ participants: inRoom(8), latestSet: playingSet() }),
			STARTS_AT,
		);

		expect(result).toBeNull();
	});

	test("starts the next set once the previous is confirmed", () => {
		const result = LobbyTransition.next(
			state({ participants: inRoom(8), latestSet: finishedSet() }),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "START_SET" });
	});

	test("removes who dropped once their set is finished", () => {
		const result = LobbyTransition.next(
			state({
				participants: [
					...inRoom(7),
					{ ...inRoom(1, 8)[0], isDroppingAfterSet: true },
				],
				latestSet: finishedSet(),
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "REMOVE", userIds: [8] });
	});

	test("keeps who dropped while their set is played", () => {
		const result = LobbyTransition.next(
			state({
				participants: [
					...inRoom(7),
					{ ...inRoom(1, 8)[0], isDroppingAfterSet: true },
				],
				latestSet: playingSet(),
			}),
			STARTS_AT,
		);

		expect(result).toBeNull();
	});

	test("a short room pings the waitlist", () => {
		const result = LobbyTransition.next(
			state({
				participants: [
					...inRoom(7),
					...participants(1, { status: "WAITLISTED" }, 20),
				],
				latestSet: finishedSet(),
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "OPEN_SLOT_CHECK" });
	});

	test("a set doesn't start while someone sitting out leaves fewer than 8 to play", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { pendingSince: STARTS_AT },
				participants: [
					...inRoom(7),
					{ ...inRoom(1, 8)[0], isSittingOut: true },
				],
				latestSet: finishedSet(),
			}),
			STARTS_AT,
		);

		expect(result).toBeNull();
	});

	test("starts the next set without who is sitting out", () => {
		const result = LobbyTransition.next(
			state({
				participants: [
					...inRoom(8),
					{ ...inRoom(1, 9)[0], isSittingOut: true },
				],
				latestSet: finishedSet(),
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "START_SET" });
	});

	test("pings the waitlist when someone sitting out leaves the room short", () => {
		const result = LobbyTransition.next(
			state({
				participants: [
					...inRoom(7),
					{ ...inRoom(1, 8)[0], isSittingOut: true },
					...participants(1, { status: "WAITLISTED" }, 20),
				],
				latestSet: finishedSet(),
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "OPEN_SLOT_CHECK" });
	});

	test("a full room short of players doesn't ping the waitlist", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { roomSize: 8, pendingSince: STARTS_AT },
				participants: [
					...inRoom(7),
					{ ...inRoom(1, 8)[0], isSittingOut: true },
					...participants(1, { status: "WAITLISTED" }, 20),
				],
				latestSet: finishedSet(),
			}),
			STARTS_AT,
		);

		expect(result).toBeNull();
	});

	test("a short room with nobody waiting stays pending", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { pendingSince: STARTS_AT },
				participants: inRoom(7),
				latestSet: finishedSet(),
			}),
			STARTS_AT,
		);

		expect(result).toBeNull();
	});

	test("fills the slot of the head of the waitlist confirming", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { roomSize: 8 },
				participants: [
					...inRoom(7),
					...participants(2, { status: "WAITLISTED" }, 20),
				],
				latestSet: finishedSet(),
				readyChecks: [
					{
						id: 1,
						expiresAt: STARTS_AT.add({ minutes: 3 }),
						users: [
							{ userId: 20, confirmedAt: STARTS_AT },
							{ userId: 21, confirmedAt: null },
						],
					},
				],
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "FILL_SLOTS", userIds: [20] });
	});

	test("a confirmer below the first on the waitlist waits out their priority", () => {
		const check = {
			id: 1,
			expiresAt: STARTS_AT.add({ minutes: 3 }),
			users: [
				{ userId: 20, confirmedAt: null },
				{ userId: 21, confirmedAt: STARTS_AT },
			],
		};
		const lobbyState = state({
			lobby: { roomSize: 8, pendingSince: STARTS_AT },
			participants: [
				...inRoom(7),
				...participants(1, { status: "WAITLISTED" }, 20),
				// confirming checks them in
				...participants(1, { status: "CHECKED_IN" }, 21),
			],
			latestSet: finishedSet(),
			readyChecks: [check],
		});

		expect(LobbyTransition.next(lobbyState, STARTS_AT)).toBeNull();
		expect(LobbyTransition.next(lobbyState, check.expiresAt)).toEqual({
			type: "FILL_SLOTS",
			userIds: [21],
		});
	});

	test("closes the ready check once the room is full", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { roomSize: 8 },
				participants: [
					...inRoom(8),
					...participants(1, { status: "WAITLISTED" }, 20),
				],
				latestSet: finishedSet(),
				readyChecks: [{ id: 1, expiresAt: STARTS_AT, users: [] }],
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "CLOSE_CHECK", readyCheckId: 1 });
	});

	test("places a late check-in as a spectator", () => {
		const result = LobbyTransition.next(
			state({
				participants: [...inRoom(8), ...participants(1, {}, 20)],
				latestSet: playingSet(),
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "FILL_SLOTS", userIds: [20] });
	});

	test("a checked in participant fills a short room without a ready check", () => {
		const result = LobbyTransition.next(
			state({
				participants: [
					...inRoom(7),
					...participants(1, { status: "WAITLISTED" }, 20),
					...participants(1, {}, 21),
				],
				latestSet: finishedSet(),
			}),
			STARTS_AT,
		);

		expect(result).toEqual({ type: "FILL_SLOTS", userIds: [21] });
	});

	test("checked in past the room size keep waiting", () => {
		const result = LobbyTransition.next(
			state({
				lobby: { roomSize: 8 },
				participants: [...inRoom(8), ...participants(2, {}, 20)],
				latestSet: playingSet(),
			}),
			STARTS_AT,
		);

		expect(result).toBeNull();
	});
});

describe("LobbyTransition.waitlist", () => {
	test("is everyone not in the room, in sign-up order", () => {
		expect(
			LobbyTransition.waitlist(
				state({
					participants: [
						...inRoom(8),
						...participants(1, { status: "WAITLISTED" }, 9),
						...participants(1, { status: "CHECKED_IN" }, 10),
					],
				}),
			),
		).toEqual([9, 10]);
	});
});

describe("LobbyTransition.slotWinners", () => {
	const PRIORITY_ENDS_AT = Temporal.Instant.fromEpochMilliseconds(1000 * 1000);
	const queue = [1, 2, 3];

	test.each([
		{
			why: "head confirms, decided early",
			confirmed: [[1, 10]],
			now: Temporal.Instant.fromEpochMilliseconds(50 * 1000),
			slots: 1,
			expected: [1],
		},
		{
			why: "only the third confirms, waits for the window",
			confirmed: [[3, 10]],
			now: Temporal.Instant.fromEpochMilliseconds(50 * 1000),
			slots: 1,
			expected: [],
		},
		{
			why: "third gets it when the window ends",
			confirmed: [[3, 10]],
			now: Temporal.Instant.fromEpochMilliseconds(1000 * 1000),
			slots: 1,
			expected: [3],
		},
		{
			why: "higher in the queue wins after the window",
			confirmed: [
				[3, 10],
				[2, 20],
			],
			now: Temporal.Instant.fromEpochMilliseconds(1000 * 1000),
			slots: 1,
			expected: [2],
		},
		{
			why: "two slots: second confirming is certain",
			confirmed: [[2, 10]],
			now: Temporal.Instant.fromEpochMilliseconds(50 * 1000),
			slots: 2,
			expected: [2],
		},
		{
			why: "after the window first come, first served",
			confirmed: [
				[3, 1100],
				[2, 1200],
			],
			now: Temporal.Instant.fromEpochMilliseconds(1300 * 1000),
			slots: 1,
			expected: [3],
		},
		{
			why: "confirming within the window beats confirming after",
			confirmed: [
				[1, 1100],
				[3, 900],
			],
			now: Temporal.Instant.fromEpochMilliseconds(1300 * 1000),
			slots: 1,
			expected: [3],
		},
	])("$why", ({ confirmed, now, slots, expected }) => {
		expect(
			LobbyTransition.slotWinners({
				slotCount: slots,
				queue,
				confirmedAtByUserId: new Map(
					confirmed.map(([userId, seconds]) => [
						userId,
						Temporal.Instant.fromEpochMilliseconds(seconds * 1000),
					]),
				),
				priorityEndsAt: PRIORITY_ENDS_AT,
				now,
			}),
		).toEqual(expected);
	});
});
