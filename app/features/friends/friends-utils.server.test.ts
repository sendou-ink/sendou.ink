import { addHours, addMinutes, subMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as AssociationFactory from "~/db/seed/factories/AssociationFactory";
import * as FriendshipFactory from "~/db/seed/factories/FriendshipFactory";
import * as LobbyFactory from "~/db/seed/factories/LobbyFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as LobbyActivity from "~/features/lobbies/core/LobbyActivity.server";
import { FRIEND_UPCOMING_LOBBY_WINDOW_HOURS } from "~/features/lobbies/lobbies-constants";
import { groupExpiresAt } from "~/features/sendouq/core/groups";
import { refreshSendouQInstance } from "~/features/sendouq/core/SendouQ.server";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { RunningTournaments } from "~/features/tournament-bracket/core/RunningTournaments.server";
import { runningTournamentWithMatch } from "~/features/tournament-bracket/core/tests/test-utils";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { friendActivityResolver } from "./friends-utils.server";

const users = UserFactory.pool();

const viewerId = () => users.id(1);
const friendId = () => users.id(2);
const outsiderId = () => users.id(3);

describe("friendActivityResolver", () => {
	beforeEach(async () => {
		await users.create(3 + FULL_GROUP_SIZE - 1);
		await FriendshipFactory.create({
			userOneId: viewerId(),
			userTwoId: friendId(),
		});
		RunningTournaments.clear();
		await refreshSendouQInstance();
		await LobbyActivity.refresh();
	});

	test("a tournament match comes before a lobby", async () => {
		await friendInStartedLobby();
		RunningTournaments.add(
			runningTournamentWithMatch({
				tournamentId: 1,
				teamOneUserIds: [friendId()],
				teamTwoUserIds: [outsiderId()],
			}),
		);

		expect((await activityOfFriend()).type).toBe("TOURNAMENT_MATCH");
	});

	test("a lobby comes before looking for members", async () => {
		const lobby = await friendInStartedLobby();
		await SQGroupFactory.create({ memberUserIds: [friendId()] });
		await refreshSendouQInstance();

		const activity = await activityOfFriend();

		expect(activity.type).toBe("LOBBY");
		expect(activity.lobbyId).toBe(lobby.id);
	});

	test("looking for members comes before an upcoming lobby", async () => {
		await friendInUpcomingLobby();
		await SQGroupFactory.create({ memberUserIds: [friendId()] });
		await refreshSendouQInstance();

		expect((await activityOfFriend()).type).toBe("SENDOUQ");
	});

	test("a full group without a match is looking for one", async () => {
		await SQGroupFactory.create({
			memberUserIds: [friendId(), ...fullGroupOthers()],
		});
		await refreshSendouQInstance();

		const activity = await activityOfFriend();

		expect(activity.type).toBe("SENDOUQ_LOOKING");
		expect(activity.subtitle).toBe("SendouQ");
	});

	test("a full group still preparing is not looking for a match", async () => {
		await SQGroupFactory.create({
			memberUserIds: [friendId(), ...fullGroupOthers()],
			status: "PREPARING",
		});
		await refreshSendouQInstance();

		expect((await activityOfFriend()).type).toBeNull();
	});

	test("an expired full group is not looking for a match", async () => {
		await SQGroupFactory.create({
			memberUserIds: [friendId(), ...fullGroupOthers()],
		});
		await refreshSendouQInstance();

		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(
			addMinutes(groupExpiresAt(dateToDatabaseTimestamp(new Date())), 1),
		);
		try {
			expect((await activityOfFriend()).type).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	test("an upcoming lobby shows when nothing else does", async () => {
		await friendInUpcomingLobby({ signedUpUserIds: [outsiderId()] });

		const activity = await activityOfFriend();

		expect(activity.type).toBe("LOBBY_UPCOMING");
		expect(activity.badge).toBe("2/8");
	});

	test("the soonest upcoming lobby of the friend shows", async () => {
		await friendInUpcomingLobby({ startsInHours: 3 });
		const soonest = await friendInUpcomingLobby({ startsInHours: 1 });

		expect((await activityOfFriend()).lobbyId).toBe(soonest.id);
	});

	test("falls back to the tournament of the row when the activity has none", async () => {
		await SQGroupFactory.create({ memberUserIds: [friendId()] });
		await refreshSendouQInstance();

		const activity = await activityOfFriend({ tournamentId: 5 });

		expect(activity.type).toBe("SENDOUQ");
		expect(activity.tournamentId).toBe(5);
	});

	test("a lobby the viewer can't see is not shown", async () => {
		const association = await AssociationFactory.create({
			userId: friendId(),
		});
		await friendInStartedLobby({ forAssociation: association.id });

		expect((await activityOfFriend()).type).toBeNull();
	});
});

describe("friendActivityResolver lobbies", () => {
	beforeEach(async () => {
		await users.create(9);
		await FriendshipFactory.create({
			userOneId: viewerId(),
			userTwoId: friendId(),
		});
		RunningTournaments.clear();
		await refreshSendouQInstance();
	});

	test("a lobby with a free spot shows with its player count", async () => {
		await friendInStartedLobby(null, { signedUpUserIds: [outsiderId()] });

		const activity = await activityOfFriend();

		expect(activity.type).toBe("LOBBY");
		expect(activity.badge).toBe("2/8");
	});

	test("a full lobby shows as playing in it", async () => {
		const lobby = await friendInStartedLobby(null, {
			name: "Evening 8s",
			signedUpUserIds: fullRoomOthers(),
		});

		const activity = await activityOfFriend();

		expect(activity.type).toBe("LOBBY_PLAYING");
		expect(activity.subtitle).toBe("Evening 8s");
		expect(activity.lobbyId).toBe(lobby.id);
		expect(activity.badge).toBeNull();
	});

	test("a lobby the viewer is already in is not shown", async () => {
		await friendInStartedLobby(null, { signedUpUserIds: [viewerId()] });

		expect((await activityOfFriend()).type).toBeNull();
	});

	test("a full lobby comes before an upcoming lobby", async () => {
		await friendInStartedLobby(null, { signedUpUserIds: fullRoomOthers() });
		await friendInUpcomingLobby();

		expect((await activityOfFriend()).type).toBe("LOBBY_PLAYING");
	});

	test("a full lobby the viewer is in is not shown", async () => {
		await friendInStartedLobby(null, {
			signedUpUserIds: [viewerId(), ...fullRoomOthers().slice(1)],
		});

		expect((await activityOfFriend()).type).toBeNull();
	});

	test("a full upcoming lobby is not shown", async () => {
		await friendInUpcomingLobby({ signedUpUserIds: fullRoomOthers() });

		expect((await activityOfFriend()).type).toBeNull();
	});

	test("a full upcoming lobby doesn't hide a later one with a free spot", async () => {
		await friendInUpcomingLobby({
			startsInHours: 1,
			signedUpUserIds: fullRoomOthers(),
		});
		const later = await friendInUpcomingLobby({ startsInHours: 3 });

		expect((await activityOfFriend()).lobbyId).toBe(later.id);
	});

	test("an upcoming lobby starting after the window is not shown", async () => {
		await friendInUpcomingLobby({
			startsInHours: FRIEND_UPCOMING_LOBBY_WINDOW_HOURS + 1,
		});

		expect((await activityOfFriend()).type).toBeNull();
	});
});

/** Group mates filling a SendouQ group with the friend */
function fullGroupOthers() {
	return users.ids(3 + FULL_GROUP_SIZE - 1).slice(3);
}

/** Everyone but the viewer and the friend, filling an 8 player room with the friend hosting */
function fullRoomOthers() {
	return users.ids(9).slice(2);
}

async function friendInStartedLobby(
	visibility: { forAssociation: number } | null = null,
	{ name, signedUpUserIds }: { name?: string; signedUpUserIds?: number[] } = {},
) {
	const lobby = await LobbyFactory.create(
		{
			...(name ? { name } : {}),
			hostUserId: friendId(),
			startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			visibility,
		},
		{ signedUpUserIds, checkedInUserIds: [friendId()] },
	);
	await LobbyActivity.refresh();

	return lobby;
}

async function friendInUpcomingLobby({
	startsInHours = 1,
	signedUpUserIds,
}: {
	startsInHours?: number;
	signedUpUserIds?: number[];
} = {}) {
	return LobbyFactory.create(
		{
			hostUserId: friendId(),
			startsAt: dateToDatabaseTimestamp(addHours(new Date(), startsInHours)),
		},
		{ signedUpUserIds },
	);
}

async function activityOfFriend({
	tournamentId = null,
}: {
	tournamentId?: number | null;
} = {}) {
	const resolve = await friendActivityResolver({
		viewerId: viewerId(),
		friendIds: [friendId()],
	});

	return resolve({
		id: friendId(),
		tournamentId,
		tournamentName: null,
		teamMemberCount: null,
		tournamentMinTeamSize: null,
	});
}
