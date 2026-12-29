import { subMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { REGULAR_USER_TEST_ID } from "~/db/seed/constants";
import { backdate } from "~/db/seed/core/backdate";
import * as FriendshipFactory from "~/db/seed/factories/FriendshipFactory";
import * as LobbyFactory from "~/db/seed/factories/LobbyFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import type { UserMapModePreferences } from "~/db/tables-json";
import * as Bans from "~/features/ban/core/Bans.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { chatRoomChannel } from "~/features/events/events-types";
import * as LobbyActivity from "~/features/lobbies/core/LobbyActivity.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import { databaseTimestampNow } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
} from "~/utils/Test";
import {
	SENDOUQ_LOOKING_PAGE,
	SENDOUQ_PREPARING_PAGE,
	SUSPENDED_PAGE,
} from "~/utils/urls";
import * as ReadyCheck from "../core/ready-check.server";
import { refreshSendouQInstance, SendouQ } from "../core/SendouQ.server";
import { FULL_GROUP_SIZE, SENDOUQ, sqGroupChannel } from "../q-constants";
import { setupReadyCheck } from "../tests/ready-check";
import { pinClockInsideSeason } from "../tests/season-clock";
import * as mutations from "./q-mutations";

vi.mock("~/features/chat/ChatSystemMessage.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("~/features/chat/ChatSystemMessage.server")
	>()),
	send: vi.fn(),
	sendPersisted: vi.fn(),
	notifyStatusChanged: vi.fn(),
	notifyNotificationsChanged: vi.fn(),
	notifyRoomsChanged: vi.fn(),
}));

const SZ_ONLY_PREFERENCE: UserMapModePreferences["modes"] = [
	{ mode: "SZ", preference: "PREFER" },
	{ mode: "TC", preference: "AVOID" },
	{ mode: "RM", preference: "AVOID" },
	{ mode: "CB", preference: "AVOID" },
];

const users = UserFactory.pool();
const actorId = () => users.id(1);
const friendId = () => users.id(2);

describe("joinQueue", () => {
	pinClockInsideSeason();

	test("the previous match's page hears of it once the new group is in place", async () => {
		await users.create(FULL_GROUP_SIZE * 2);
		const match = await SQMatchFactory.create(
			{
				alphaUserIds: users.ids().slice(0, FULL_GROUP_SIZE),
				bravoUserIds: users.ids().slice(FULL_GROUP_SIZE),
				isMatchmade: true,
			},
			{ isConcluded: true },
		);
		await refreshSendouQInstance();
		const channel = chatRoomChannel(match.chatRoomId!);
		const hadNewGroupWhenSent: boolean[] = [];
		vi.mocked(ChatSystemMessage.send).mockImplementation((broadcast) => {
			if (!Array.isArray(broadcast) && broadcast.channel === channel) {
				hadNewGroupWhenSent.push(Boolean(SendouQ.findOwnGroup(actorId())));
			}
		});

		await callMutation(() => mutations.joinQueue({ direct: true }), {
			user: actorId(),
		});
		vi.mocked(ChatSystemMessage.send).mockReset();

		expect(hadNewGroupWhenSent).toEqual([true]);
	});
});

describe("joinGroup", () => {
	pinClockInsideSeason();

	test("redirects a member using their own group's invite link to the group", async () => {
		const admin = await UserFactory.createAdmin();
		const group = await SQGroupFactory.create({
			status: "PREPARING",
			memberUserIds: [admin.id],
		});
		await refreshSendouQInstance();
		const inviteCode = SendouQ.findOwnGroup(admin.id)!.inviteCode;

		const response = await callMutationAnswer(
			() => mutations.joinGroup(inviteCode),
			{ user: "admin" },
		);

		expect(response.headers.get("Location")).toBe(SENDOUQ_PREPARING_PAGE);
		const members = await db
			.selectFrom("GroupMember")
			.select("userId")
			.where("groupId", "=", group.id)
			.execute();
		expect(members).toEqual([{ userId: admin.id }]);
	});
});

describe("matchUp", () => {
	const prepareGroups = async () => {
		const owner = await UserFactory.createAdmin(null, {
			matchProfile: {
				mapModePreferences: {
					modes: SZ_ONLY_PREFERENCE,
					pool: [{ mode: "SZ", stages: [...stageIds].slice(0, 7) }],
				},
			},
		});
		const ownMembers = await UserFactory.createMany(FULL_GROUP_SIZE - 1);

		const theirOwner = await UserFactory.create(null, {
			matchProfile: {
				mapModePreferences: {
					modes: SZ_ONLY_PREFERENCE,
					pool: [
						{
							mode: "SZ",
							stages: [...stageIds].slice(0, 20).reverse().slice(0, 7),
						},
					],
				},
			},
		});
		const theirMembers = await UserFactory.createMany(FULL_GROUP_SIZE - 1);

		const theirGroup = await SQGroupFactory.create({
			memberUserIds: [theirOwner.id, ...theirMembers.map((user) => user.id)],
		});
		const ownGroup = await SQGroupFactory.create(
			{ memberUserIds: [owner.id, ...ownMembers.map((user) => user.id)] },
			{ likedByGroupIds: [theirGroup.id] },
		);

		return { owner, ownGroup, theirGroup, teammate: ownMembers[0] };
	};

	/** Confirms every member of both groups as ready, which is what creates the match. */
	const confirmEveryoneReady = async (groupId: number) => {
		while (true) {
			const readyCheck =
				await SQGroupRepository.findReadyCheckByGroupId(groupId);
			if (!readyCheck) return;

			const nextToConfirm = readyCheck.members.find(
				(member) => !member.confirmedAt,
			);
			invariant(nextToConfirm, "Everyone confirmed but no match was created");

			await ReadyCheck.confirm({ readyCheck, userId: nextToConfirm.userId });
		}
	};

	test("doesn't create a match with a group that hasn't challenged us", async () => {
		const owner = await UserFactory.createAdmin();
		const ownMembers = await UserFactory.createMany(FULL_GROUP_SIZE - 1);
		const theirMembers = await UserFactory.createMany(FULL_GROUP_SIZE);

		const theirGroup = await SQGroupFactory.create({
			memberUserIds: theirMembers.map((user) => user.id),
		});
		await SQGroupFactory.create({
			memberUserIds: [owner.id, ...ownMembers.map((user) => user.id)],
		});
		await refreshSendouQInstance();

		await callMutation(() => mutations.matchUp(theirGroup.id), {
			user: "admin",
		});

		const matches = await db.selectFrom("GroupMatch").selectAll().execute();
		expect(matches).toHaveLength(0);
	});

	test("doesn't create a rated match after the season has ended", async () => {
		const groups = await prepareGroups();

		const season = Seasons.currentOrPrevious()!;
		vi.useFakeTimers();
		try {
			// both groups were queueing when the season ended a moment ago
			vi.setSystemTime(new Date(season.ends.getTime() + 10 * 60 * 1000));
			// biome-ignore lint/plugin: no production write reaches this state, it is produced by time passing while the group idles in the queue
			await db
				.updateTable("Group")
				.set({ latestActionAt: databaseTimestampNow() })
				.execute();
			await refreshSendouQInstance();

			await callMutation(() => mutations.matchUp(groups.theirGroup.id), {
				user: "admin",
			}).catch(() => undefined);
			await confirmEveryoneReady(groups.ownGroup.id);

			const matches = await db.selectFrom("GroupMatch").selectAll().execute();
			expect(matches).toHaveLength(0);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("SendouQ preparing page", () => {
	pinClockInsideSeason();

	const preparingGroup = async () => {
		const group = await SQGroupFactory.create({
			status: "PREPARING",
			memberUserIds: users.ids(),
		});
		await refreshSendouQInstance();

		return group;
	};

	beforeEach(async () => {
		await users.create(2);
		vi.mocked(ChatSystemMessage.send).mockClear();
	});

	test("joining the queue refreshes the other members' preparing page", async () => {
		const group = await preparingGroup();

		await callMutation(() => mutations.startLooking(), { user: actorId() });

		expect(ChatSystemMessage.send).toHaveBeenCalledWith(
			expect.arrayContaining([{ channel: sqGroupChannel(group.id) }]),
		);
	});

	test("leaving the group refreshes the other members' preparing page", async () => {
		const group = await preparingGroup();

		await callMutation(() => mutations.leaveGroup(), { user: actorId() });

		expect(ChatSystemMessage.send).toHaveBeenCalledWith({
			channel: sqGroupChannel(group.id),
		});
	});
});

describe("addFriend", () => {
	pinClockInsideSeason();

	beforeEach(async () => {
		await users.create(2);
	});

	const actorPreparingAlone = async () => {
		await SQGroupFactory.create({
			status: "PREPARING",
			memberUserIds: [actorId()],
		});
		await refreshSendouQInstance();
	};

	test("adds a friend to the group", async () => {
		await FriendshipFactory.create({
			userOneId: actorId(),
			userTwoId: friendId(),
		});
		await actorPreparingAlone();

		await callMutation(() => mutations.addFriend(friendId()), {
			user: actorId(),
		});

		expect(SendouQ.findOwnGroup(friendId())).toBeDefined();
	});

	test("doesn't add a friend who is checked in to a lobby", async () => {
		await FriendshipFactory.create({
			userOneId: actorId(),
			userTwoId: friendId(),
		});
		await LobbyFactory.create(
			{ hostUserId: friendId() },
			{ checkedInUserIds: [friendId()] },
		);
		await LobbyActivity.refresh();
		await actorPreparingAlone();

		const response = await callMutationAnswer(
			() => mutations.addFriend(friendId()),
			{
				user: actorId(),
			},
		);

		assertResponseErrored(response, "is in a lobby");
		expect(SendouQ.findOwnGroup(friendId())).toBeUndefined();
	});

	test("doesn't add a friend with a new account who set their friend code under a day ago", async () => {
		const newAccountFriend = await UserFactory.create({
			discordId: UserFactory.discordIdCreatedAt(new Date()),
		});
		await FriendshipFactory.create({
			userOneId: actorId(),
			userTwoId: newAccountFriend.id,
		});
		await actorPreparingAlone();

		const response = await callMutationAnswer(
			() => mutations.addFriend(newAccountFriend.id),
			{
				user: actorId(),
			},
		);

		assertResponseErrored(response, "can't join the queue yet");
		expect(SendouQ.findOwnGroup(newAccountFriend.id)).toBeUndefined();
	});
});

describe("confirmReady", () => {
	pinClockInsideSeason();

	test("readying up after it ran out of time sends the group back to looking", async () => {
		const { ownGroup, ownMembers } = await setupReadyCheck();

		const readyCheck = await SQGroupRepository.findReadyCheckByGroupId(
			ownGroup.id,
		);
		invariant(readyCheck);
		await backdate("GroupReadyCheck", readyCheck.id, {
			createdAt: subMinutes(new Date(), SENDOUQ.READY_CHECK_MINUTES + 1),
		});

		const response = await callMutationAnswer(() => mutations.confirmReady(), {
			user: "admin",
		});

		expect(response.headers.get("Location")).toBe(SENDOUQ_LOOKING_PAGE);
		// the check is over, not confirmed
		expect(
			await SQGroupRepository.findReadyCheckByGroupId(ownGroup.id),
		).toBeUndefined();
		expect(
			await SQGroupRepository.findAllMissedReadyCheckUserIdsByGroupId(
				ownGroup.id,
			),
		).toEqual(ownMembers.map((member) => member.id));
	});
});

describe("addFriendCode", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("sets the friend code of the viewer", async () => {
		await UserFactory.createRegular({ friendCode: null });

		await callMutation(
			() => mutations.addFriendCode({ friendCode: "1234-5678-9012" }),
			{ user: "regular" },
		);

		expect(
			(await UserRepository.findCurrentFriendCodeByUserId(REGULAR_USER_TEST_ID))
				?.friendCode,
		).toBe("1234-5678-9012");
	});

	test("a friend code another account uses bans the viewer", async () => {
		await UserFactory.setFriendCode(actorId(), "1234-5678-9012");
		await UserFactory.createRegular({ friendCode: null });

		const response = await callMutationAnswer(
			() => mutations.addFriendCode({ friendCode: "1234-5678-9012" }),
			{ user: "regular" },
		);

		invariant(response instanceof Response, "Expected a redirect");
		expect(response.headers.get("Location")).toBe(SUSPENDED_PAGE);
		expect(Bans.isBanned(REGULAR_USER_TEST_ID)).toBe(true);
	});
});
