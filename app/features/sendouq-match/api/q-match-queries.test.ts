import { beforeEach, describe, expect, test } from "vitest";
import * as MapNoteFactory from "~/db/seed/factories/MapNoteFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import { refreshSendouQInstance } from "~/features/sendouq/core/SendouQ.server";
import { timeAgo } from "~/utils/dates";
import { readQuery } from "~/utils/Test";
import * as queries from "./q-match-queries";

const users = UserFactory.pool();

// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is site staff
const staffId = () => users.id(1);
const outsiderId = () => users.id(10);
const alphaUserIds = () => [users.id(2), users.id(3), users.id(4), users.id(5)];
const bravoUserIds = () => [users.id(6), users.id(7), users.id(8), users.id(9)];

beforeEach(async () => {
	await users.create(10);
});

const createMatch = (
	options: { isConcluded?: boolean; createdAt?: Temporal.Instant } = {},
) =>
	SQMatchFactory.create(
		{
			alphaUserIds: alphaUserIds(),
			bravoUserIds: bravoUserIds(),
		},
		options,
	);

const groupChatRoomId = async (groupId: number) =>
	(
		await db
			.selectFrom("Group")
			.select("Group.chatRoomId")
			.where("Group.id", "=", groupId)
			.executeTakeFirstOrThrow()
	).chatRoomId;

const loadAs = (userId: number, matchId: number) =>
	readQuery(() => queries.sqMatchDetails(String(matchId)), { user: userId });

const chatRoomsOf = (userId: number, matchId: number) =>
	readQuery(() => queries.sqMatchChatRooms(String(matchId)), {
		user: userId,
	});

const surfacedRooms = (chatRooms: Awaited<ReturnType<typeof chatRoomsOf>>) =>
	chatRooms.map(({ room, autoOpen, label }) => ({
		roomId: room.id,
		autoOpen,
		label,
	}));

const statusOf = (answer: Promise<unknown>) =>
	answer.then(
		() => null,
		(error: Response) => error.status,
	);

describe("sqMatchReportedWeapons", () => {
	test.each(["999999", "not-an-id"])(
		"is a 404 for a match that doesn't exist (%s)",
		async (matchId) => {
			expect(
				await statusOf(
					readQuery(() => queries.sqMatchReportedWeapons(matchId)),
				),
			).toBe(404);
		},
	);
});

describe("sqMatchChatRooms", () => {
	test("surfaces both group chats read-only to staff outside the match", async () => {
		const match = await createMatch();

		const chatRooms = await chatRoomsOf(staffId(), match.id);

		expect(surfacedRooms(chatRooms)).toEqual([
			{ roomId: match.chatRoomId, autoOpen: true },
			{
				roomId: await groupChatRoomId(match.alphaGroup.id),
				autoOpen: false,
				label: "Group Alpha",
			},
			{
				roomId: await groupChatRoomId(match.bravoGroup.id),
				autoOpen: false,
				label: "Group Bravo",
			},
		]);
		// only the room opening on arrival brings its history along
		expect(chatRooms.map((entry) => entry.messages !== null)).toEqual([
			true,
			false,
			false,
		]);
	});

	test("gives a participant the match chat and their own group chat only", async () => {
		const match = await createMatch();

		const chatRooms = await chatRoomsOf(alphaUserIds()[0], match.id);

		expect(surfacedRooms(chatRooms)).toEqual([
			{ roomId: match.chatRoomId, autoOpen: true },
			{
				roomId: await groupChatRoomId(match.alphaGroup.id),
				autoOpen: true,
			},
		]);
	});

	test("gives an outsider no chat rooms at all", async () => {
		const match = await createMatch();

		expect(await chatRoomsOf(outsiderId(), match.id)).toEqual([]);
	});

	test("gives no chat rooms for a match that doesn't exist", async () => {
		expect(await chatRoomsOf(staffId(), 999_999)).toEqual([]);
	});
});

describe("sqMatchDetails", () => {
	test("is a 404 for a match that doesn't exist", async () => {
		expect(await statusOf(loadAs(staffId(), 999_999))).toBe(404);
	});

	describe("friend codes", () => {
		const opponentFriendCode = (data: Awaited<ReturnType<typeof loadAs>>) =>
			data.match.groupBravo.members.find(
				(member) => member.id === bravoUserIds()[0],
			)?.friendCode;

		test("reveals them to a participant of a recent match", async () => {
			const match = await createMatch();

			const data = await loadAs(alphaUserIds()[0], match.id);

			expect(opponentFriendCode(data)).toBeTruthy();
		});

		test("hides them from a participant once the match is over a month old", async () => {
			const match = await createMatch({ createdAt: timeAgo({ months: 2 }) });

			const data = await loadAs(alphaUserIds()[0], match.id);

			expect(opponentFriendCode(data)).toBeUndefined();
		});

		test("keeps revealing them to staff for an old match", async () => {
			const match = await createMatch({ createdAt: timeAgo({ months: 2 }) });

			const data = await loadAs(staffId(), match.id);

			expect(opponentFriendCode(data)).toBeTruthy();
		});

		test("hides them from an outsider", async () => {
			const match = await createMatch();

			const data = await loadAs(outsiderId(), match.id);

			expect(opponentFriendCode(data)).toBeUndefined();
		});
	});

	describe("map notes", () => {
		const NOTED_MAP = { mode: "SZ", stageId: 9 } as const;
		const OTHER_MAP = { mode: "TC", stageId: 3 } as const;

		test.each([
			{ why: "noted one is being played", reportedMapCount: 0, expected: true },
			{ why: "noted one was played", reportedMapCount: 1, expected: false },
		])(
			"tells whether the viewer has some for the current map when the $why",
			async ({ reportedMapCount, expected }) => {
				await MapNoteFactory.create({
					authorId: alphaUserIds()[0],
					tabs: [{ board: PlanDocument.empty(NOTED_MAP) }],
				});
				const match = await SQMatchFactory.create(
					{
						alphaUserIds: alphaUserIds(),
						bravoUserIds: bravoUserIds(),
						mapList: [NOTED_MAP, OTHER_MAP].map((map) => ({
							...map,
							source: "BOTH",
						})),
					},
					{ reportedMapCount },
				);

				const data = await loadAs(alphaUserIds()[0], match.id);

				expect(data.hasMapNotes).toBe(expected);
			},
		);
	});

	describe("requeueing with the same group", () => {
		const queueElsewhere = async (userId: number) => {
			await SQGroupFactory.create({ memberUserIds: [userId] });
			await refreshSendouQInstance();
		};

		test("offers the requeue while every member is free of other groups", async () => {
			const match = await createMatch({ isConcluded: true });
			await refreshSendouQInstance();

			const data = await loadAs(alphaUserIds()[0], match.id);

			expect(data.hasJoinedNewGroup).toBe(false);
			expect(data.someGroupMemberHasJoinedNewGroup).toBe(false);
		});

		test("points the member who queued elsewhere to their new group", async () => {
			const match = await createMatch({ isConcluded: true });
			await queueElsewhere(alphaUserIds()[1]);

			const data = await loadAs(alphaUserIds()[1], match.id);

			expect(data.hasJoinedNewGroup).toBe(true);
		});

		test("blocks the requeue for the rest of the group too", async () => {
			const match = await createMatch({ isConcluded: true });
			await queueElsewhere(alphaUserIds()[1]);

			const data = await loadAs(alphaUserIds()[0], match.id);

			expect(data.hasJoinedNewGroup).toBe(false);
			expect(data.someGroupMemberHasJoinedNewGroup).toBe(true);
		});

		test("leaves the other group's requeue alone", async () => {
			const match = await createMatch({ isConcluded: true });
			await queueElsewhere(alphaUserIds()[1]);

			const data = await loadAs(bravoUserIds()[0], match.id);

			expect(data.hasJoinedNewGroup).toBe(false);
			expect(data.someGroupMemberHasJoinedNewGroup).toBe(false);
		});
	});
});
