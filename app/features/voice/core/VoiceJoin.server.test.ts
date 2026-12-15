import { beforeEach, describe, expect, test, vi } from "vitest";
import * as Bans from "~/features/ban/core/Bans.server";
import type { ResolvedRoom } from "~/features/chat/ChatRoomResolver.server";
import { databaseTimestampNow } from "~/utils/dates";
import * as VoiceRepository from "../VoiceRepository.server";
import * as VoiceAvailability from "./VoiceAvailability.server";
import * as VoiceJoin from "./VoiceJoin.server";

vi.mock("~/features/ban/core/Bans.server", () => ({
	isBanned: vi.fn(() => false),
}));
vi.mock("../VoiceRepository.server", () => ({
	hasBeenKicked: vi.fn(async () => false),
}));
vi.mock("./VoiceAvailability.server", () => ({
	isAvailable: vi.fn(async () => true),
}));

const PLAYER_ID = 1;
const TEAMMATE_ID = 2;
const OUTSIDER_ID = 3;

beforeEach(() => {
	vi.mocked(Bans.isBanned).mockReturnValue(false);
	vi.mocked(VoiceRepository.hasBeenKicked).mockResolvedValue(false);
	vi.mocked(VoiceAvailability.isAvailable).mockResolvedValue(true);
});

describe("VoiceJoin.joinBlock", () => {
	test("lets a participant of an available room join", async () => {
		expect(await VoiceJoin.joinBlock(room(), PLAYER_ID)).toBeNull();
	});

	test.each([
		{
			why: "not a participant",
			setup: () => {},
			userId: OUTSIDER_ID,
			expected: "NO_ACCESS",
		},
		{
			why: "banned",
			setup: () => vi.mocked(Bans.isBanned).mockReturnValue(true),
			userId: PLAYER_ID,
			expected: "BANNED",
		},
		{
			why: "kicked",
			setup: () =>
				vi.mocked(VoiceRepository.hasBeenKicked).mockResolvedValue(true),
			userId: PLAYER_ID,
			expected: "KICKED",
		},
		{
			why: "voice unavailable",
			setup: () =>
				vi.mocked(VoiceAvailability.isAvailable).mockResolvedValue(false),
			userId: PLAYER_ID,
			expected: "UNAVAILABLE",
		},
	])("blocks when $why", async ({ setup, userId, expected }) => {
		setup();

		expect(await VoiceJoin.joinBlock(room(), userId)).toBe(expected);
	});

	test("an access block wins over voice being unavailable", async () => {
		vi.mocked(VoiceRepository.hasBeenKicked).mockResolvedValue(true);
		vi.mocked(VoiceAvailability.isAvailable).mockResolvedValue(false);

		expect(await VoiceJoin.joinBlock(room(), PLAYER_ID)).toBe("KICKED");
	});

	test("blocks a room type without voice", async () => {
		expect(await VoiceJoin.joinBlock(room({ type: "SCRIM" }), PLAYER_ID)).toBe(
			"NO_ACCESS",
		);
	});
});

describe("VoiceJoin.joinableRoomIds", () => {
	test("returns only the rooms the user can join", async () => {
		const rooms = [
			room({ roomId: 1 }),
			room({ roomId: 2, type: "SCRIM" }),
			room({ roomId: 3, inactive: true }),
			room({ roomId: 4, participantUserIds: [TEAMMATE_ID] }),
		];

		expect(await VoiceJoin.joinableRoomIds(rooms, PLAYER_ID)).toEqual(
			new Set([1]),
		);
	});

	test("returns nothing for a banned user", async () => {
		vi.mocked(Bans.isBanned).mockReturnValue(true);

		expect(await VoiceJoin.joinableRoomIds([room()], PLAYER_ID)).toEqual(
			new Set(),
		);
	});

	test("leaves out a room whose voice feature is unavailable", async () => {
		vi.mocked(VoiceAvailability.isAvailable).mockResolvedValue(false);

		expect(await VoiceJoin.joinableRoomIds([room()], PLAYER_ID)).toEqual(
			new Set(),
		);
	});

	test("keeps a room the user was kicked from, the client's room load has the last word", async () => {
		vi.mocked(VoiceRepository.hasBeenKicked).mockResolvedValue(true);

		expect(await VoiceJoin.joinableRoomIds([room()], PLAYER_ID)).toEqual(
			new Set([1]),
		);
	});
});

function room(overrides: Partial<ResolvedRoom> = {}): ResolvedRoom {
	return {
		roomId: 1,
		type: "SQ_MATCH",
		titleParams: {},
		url: "/",
		imageUrl: null,
		participantUserIds: [PLAYER_ID, TEAMMATE_ID],
		labelByUserId: {},
		permissions: {
			VIEW: [PLAYER_ID, TEAMMATE_ID],
			POST: [PLAYER_ID, TEAMMATE_ID],
			OBSERVE: [],
		},
		expiresAt: databaseTimestampNow() + 3600,
		closedAt: null,
		inactive: false,
		isLookingForMembers: false,
		isOpenToBannedUsers: false,
		...overrides,
	};
}
