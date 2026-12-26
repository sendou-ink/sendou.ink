import { addDays, addMinutes, subDays, subMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { REGULAR_USER_TEST_ID } from "~/db/seed/constants";
import * as FriendshipFactory from "~/db/seed/factories/FriendshipFactory";
import * as LobbyFactory from "~/db/seed/factories/LobbyFactory";
import * as SavedCalendarEventFactory from "~/db/seed/factories/SavedCalendarEventFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as calendarQueries from "~/features/calendar/api/calendar-queries";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as frontPageQueries from "~/features/front-page/api/front-page-queries";
import * as LobbyActivity from "~/features/lobbies/core/LobbyActivity.server";
import { clearSentNotificationsForTesting } from "~/features/notifications/core/notify.server";
import * as NotificationRepository from "~/features/notifications/NotificationRepository.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import {
	tournamentChannel,
	tournamentTeamChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import * as TournamentLFGRepository from "~/features/tournament-lfg/TournamentLFGRepository.server";
import { tournamentLFGChannel } from "~/features/tournament-lfg/tournament-lfg-utils";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { callMutation, callMutationAnswer } from "~/utils/Test";
import { errorToastMessageOf } from "~/utils/toasts.server";
import * as SavedCalendarEventRepository from "../SavedCalendarEventRepository.server";
import { TOURNAMENT } from "../tournament-constants";
import * as mutations from "./tournament-mutations";

vi.mock("~/features/chat/ChatSystemMessage.server", () => ({
	send: vi.fn(),
	notifyStatusChanged: vi.fn(),
	notifyNotificationsChanged: vi.fn(),
	notifyRoomsChanged: vi.fn(),
	notifyRoomsChangedByRoomIds: vi.fn(),
}));

/** `maxMembersPerTeam` of a regular 4v4 tournament that sets no limit of its own. */
const MAX_ROSTER_SIZE = 6;

const users = UserFactory.pool();

const saverId = () => users.id(1);
const draftOrganizerId = () => users.id(2);

describe("saveTournament", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("responds 404 to saving a draft tournament of someone else", async () => {
		const draft = await TournamentFactory.create({
			authorId: draftOrganizerId(),
			isDraft: true,
		});

		expect(await save(draft.id)).toMatchObject({ status: 404 });
		expect(await isSaved(draft.id)).toBe(false);
	});

	test("tournaments saved in the past don't count towards the saved limit", async () => {
		for (let i = 0; i < TOURNAMENT.MAX_SAVED_COUNT; i++) {
			await saveTournamentStartingAt(subDays(new Date(), 30 + i));
		}
		const upcoming = await createTournamentStartingAt(addDays(new Date(), 7));

		const response = await save(upcoming.id);

		expect(errorToastMessageOf(response)).toBeNull();
		expect(await isSaved(upcoming.id)).toBe(true);
	});

	test("rejects saving once the limit of upcoming saved tournaments is reached", async () => {
		for (let i = 0; i < TOURNAMENT.MAX_SAVED_COUNT; i++) {
			await saveTournamentStartingAt(addDays(new Date(), 1 + i));
		}
		const upcoming = await createTournamentStartingAt(addDays(new Date(), 30));

		const response = await save(upcoming.id);

		expect(errorToastMessageOf(response)).toBe(
			"Maximum saved tournaments reached",
		);
		expect(await isSaved(upcoming.id)).toBe(false);
	});
});

function createTournamentStartingAt(startTime: Date) {
	return TournamentFactory.create({
		authorId: saverId(),
		startTimes: [dateToDatabaseTimestamp(startTime)],
	});
}

async function saveTournamentStartingAt(startTime: Date) {
	const tournament = await createTournamentStartingAt(startTime);
	await SavedCalendarEventFactory.create({
		userId: saverId(),
		tournamentId: tournament.id,
	});
}

function save(tournamentId: number) {
	return callMutationAnswer(() => mutations.saveTournament(tournamentId), {
		user: saverId(),
	});
}

function isSaved(tournamentId: number) {
	return SavedCalendarEventRepository.isSaved({
		userId: saverId(),
		tournamentId,
	});
}

const joinWithInviteOf = async ({
	tournamentId,
	teamId,
	userId,
}: {
	tournamentId: number;
	teamId: number;
	userId: number;
}) => {
	const { inviteCode } = await db
		.selectFrom("TournamentTeam")
		.select("inviteCode")
		.where("id", "=", teamId)
		.executeTakeFirstOrThrow();

	return callMutationAnswer(
		() => mutations.joinTeam({ tournamentId, inviteCode }),
		{ user: userId },
	);
};

const subId = () => users.id(9);

describe("joinTeam", () => {
	beforeEach(async () => {
		await users.create(9);
	});

	test("joining a team unsaves the tournament", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: users.ids(4),
		});
		await SavedCalendarEventFactory.create({
			userId: subId(),
			tournamentId: tournament.id,
		});

		const response = await joinWithInviteOf({
			tournamentId: tournament.id,
			teamId: team.id,
			userId: subId(),
		});

		expect((response as Response).status).toBe(302);
		expect(
			await SavedCalendarEventRepository.isSaved({
				userId: subId(),
				tournamentId: tournament.id,
			}),
		).toBe(false);
	});

	test("a player whose team never checked in can sub for another team after the start", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
		});

		const needsSub = await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: users.ids(4) },
			{ isCheckedIn: true },
		);
		await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: users.ids(8).slice(4) },
			{ isCheckedIn: true },
		);
		const notCheckedIn = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [subId()],
		});

		await TournamentFactory.startBracket(tournament.id);

		expect(
			(await tournamentFromDB(tournament.id)).teamMemberOfByUser({
				id: subId(),
			}),
		).toBeNull();

		const response = await joinWithInviteOf({
			tournamentId: tournament.id,
			teamId: needsSub.id,
			userId: subId(),
		});

		expect((response as Response).status).toBe(302);
		const subTeamIds = await db
			.selectFrom("TournamentTeamMember")
			.select("tournamentTeamId")
			.where("userId", "=", subId())
			.execute();
		expect(subTeamIds.map((row) => row.tournamentTeamId)).toEqual(
			expect.arrayContaining([needsSub.id, notCheckedIn.id]),
		);
		expect(subTeamIds).toHaveLength(2);
	});

	test("a player on a checked-in team can't join another team after the start", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
		});

		const needsSub = await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: users.ids(4) },
			{ isCheckedIn: true },
		);
		await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [...users.ids(8).slice(4), subId()],
			},
			{ isCheckedIn: true },
		);

		await TournamentFactory.startBracket(tournament.id);

		const response = await joinWithInviteOf({
			tournamentId: tournament.id,
			teamId: needsSub.id,
			userId: subId(),
		});

		expect(errorToastMessageOf(response)).toBe(
			"Leave your current team before joining another",
		);
	});

	test.each([
		{ why: "leaves the queue once full", memberCount: 5, isLooking: false },
		{
			why: "stays in the queue with room left",
			memberCount: 4,
			isLooking: true,
		},
	])(
		"a looking team joined by its invite link $why",
		async ({ memberCount, isLooking }) => {
			const tournament = await TournamentFactory.create({
				authorId: users.id(1),
				startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
			});
			const team = await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: users.ids(memberCount) },
				{ isLooking: true },
			);

			await joinWithInviteOf({
				tournamentId: tournament.id,
				teamId: team.id,
				userId: subId(),
			});

			const lookingTeamIds = (
				await TournamentLFGRepository.findLookingTeamsByTournamentId(
					tournament.id,
				)
			).map((group) => group.id);
			expect(lookingTeamIds.includes(team.id)).toBe(isLooking);
		},
	);
});

const memberCountOfOnlyTeam = async (tournamentId: number) => {
	const { count } = await db
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.select((eb) => eb.fn.countAll<number>().as("count"))
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.executeTakeFirstOrThrow();

	return count;
};

/** Open tournament with one team of `rosterSize` captained by the submitting user, plus a friend to add. */
const scenario = async ({
	rosterSize,
	requireInGameNames = false,
}: {
	rosterSize: number;
	requireInGameNames?: boolean;
}) => {
	const captain = await UserFactory.createRegular({
		profile: requireInGameNames ? { inGameName: "Captain#1234" } : null,
	});
	// without an in-game name of their own
	const friend = await UserFactory.create({ profile: null });
	const teammates = await UserFactory.createMany(rosterSize - 1);

	await FriendshipFactory.create({
		userOneId: captain.id,
		userTwoId: friend.id,
	});

	const tournament = await TournamentFactory.create({
		authorId: captain.id,
		startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		requireInGameNames,
	});

	const team = await TournamentTeamFactory.create({
		tournamentId: tournament.id,
		memberUserIds: [captain.id, ...teammates.map((user) => user.id)],
	});

	return {
		tournamentId: tournament.id,
		teamId: team.id,
		addFriend: () =>
			callMutationAnswer(
				() =>
					mutations.addPlayer({
						tournamentId: tournament.id,
						userId: friend.id,
					}),
				{ user: "regular" },
			),
	};
};

describe("addPlayer", () => {
	test("adds a player to a team with room left", async () => {
		const { tournamentId, addFriend } = await scenario({
			rosterSize: MAX_ROSTER_SIZE - 1,
		});

		await addFriend();

		expect(await memberCountOfOnlyTeam(tournamentId)).toBe(MAX_ROSTER_SIZE);
	});

	test("refreshes the LFG page, the admin teams page and the team's register page", async () => {
		vi.mocked(ChatSystemMessage.send).mockClear();
		const { tournamentId, teamId, addFriend } = await scenario({
			rosterSize: 1,
		});

		await addFriend();

		for (const channel of [
			tournamentLFGChannel(tournamentId),
			tournamentChannel(tournamentId),
			tournamentTeamChannel({ tournamentId, teamId }),
		]) {
			expect(ChatSystemMessage.send).toHaveBeenCalledWith({ channel });
		}
	});

	test("does not add a player to a team already at max capacity", async () => {
		const { tournamentId, addFriend } = await scenario({
			rosterSize: MAX_ROSTER_SIZE,
		});

		expect(errorToastMessageOf(await addFriend())).toBe(
			"Team is already at max capacity",
		);

		expect(await memberCountOfOnlyTeam(tournamentId)).toBe(MAX_ROSTER_SIZE);
	});

	test("does not add a player without an in-game name when the tournament requires one", async () => {
		const { tournamentId, addFriend } = await scenario({
			rosterSize: 1,
			requireInGameNames: true,
		});

		expect(errorToastMessageOf(await addFriend())).toContain("no in-game name");

		expect(await memberCountOfOnlyTeam(tournamentId)).toBe(1);
	});
});

describe("checkIn", () => {
	test("checks in while active in a lobby", async () => {
		const captain = await UserFactory.createRegular();
		const teammates = await UserFactory.createMany(3);
		const tournament = await TournamentFactory.create({
			authorId: captain.id,
			startTimes: [dateToDatabaseTimestamp(addMinutes(new Date(), 30))],
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [captain.id, ...teammates.map((user) => user.id)],
		});
		await LobbyFactory.create(
			{
				hostUserId: captain.id,
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{ checkedInUserIds: [captain.id] },
		);
		await LobbyActivity.refresh();

		await callMutation(() => mutations.checkIn(tournament.id), {
			user: "regular",
		});

		const checkIn = await db
			.selectFrom("TournamentTeamCheckIn")
			.select("checkedInAt")
			.where("tournamentTeamId", "=", team.id)
			.executeTakeFirst();
		expect(checkIn).toBeDefined();
	});

	test("refreshes the tournament's live viewers", async () => {
		vi.mocked(ChatSystemMessage.send).mockClear();
		const captain = await UserFactory.createRegular();
		const teammates = await UserFactory.createMany(3);
		const tournament = await TournamentFactory.create({
			authorId: captain.id,
			startTimes: [dateToDatabaseTimestamp(addMinutes(new Date(), 30))],
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [captain.id, ...teammates.map((user) => user.id)],
		});

		await callMutation(() => mutations.checkIn(tournament.id), {
			user: "regular",
		});

		expect(ChatSystemMessage.send).toHaveBeenCalledWith({
			channel: tournamentChannel(tournament.id),
		});
	});
});

describe("leaveTeam", () => {
	const LEAVER_USERNAME = "Leaver";
	const TEAM_NAME = "Chimera";

	beforeEach(() => {
		clearSentNotificationsForTesting();
	});

	/** Open tournament with a 4-player team the submitting user is a non-captain member of. */
	const leaveScenario = async ({
		isTest = false,
	}: {
		isTest?: boolean;
	} = {}) => {
		const leaver = await UserFactory.createRegular({
			defaultName: LEAVER_USERNAME,
		});
		const [captain, ...teammates] = await UserFactory.createMany(3);
		const tournament = await TournamentFactory.create({
			authorId: captain.id,
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
			isTest,
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: { name: TEAM_NAME, prefersNotToHost: 0, teamId: null },
			memberUserIds: [
				captain.id,
				leaver.id,
				...teammates.map((user) => user.id),
			],
		});

		return {
			tournamentId: tournament.id,
			leaverId: leaver.id,
			remainingMemberIds: [captain.id, ...teammates.map((user) => user.id)],
			leave: async () => {
				await callMutation(() => mutations.leaveTeam(tournament.id), {
					user: "regular",
				});

				expect(await memberCountOfOnlyTeam(tournament.id)).toBe(3);
			},
		};
	};

	const teamMemberLeftNotificationsOf = async (userId: number) =>
		(await NotificationRepository.findByUserId(userId)).filter(
			(notification) => notification.type === "TO_TEAM_MEMBER_LEFT",
		);

	test("notifies the remaining members of who left which team", async () => {
		const { leave, remainingMemberIds, tournamentId } = await leaveScenario();

		await leave();

		for (const userId of remainingMemberIds) {
			expect(await teamMemberLeftNotificationsOf(userId)).toEqual([
				expect.objectContaining({
					meta: expect.objectContaining({
						tournamentId,
						teamName: TEAM_NAME,
						leaverUsername: LEAVER_USERNAME,
					}),
				}),
			]);
		}
	});

	test("does not notify the member who left", async () => {
		const { leave, leaverId } = await leaveScenario();

		await leave();

		expect(await teamMemberLeftNotificationsOf(leaverId)).toEqual([]);
	});

	test("does not notify in a test tournament", async () => {
		const { leave, remainingMemberIds } = await leaveScenario({
			isTest: true,
		});

		await leave();

		for (const userId of remainingMemberIds) {
			expect(await teamMemberLeftNotificationsOf(userId)).toEqual([]);
		}
	});
});

describe("unregister", () => {
	test("refreshes the calendar and the front page, which list the tournament's team count", async () => {
		await users.create(1);
		const tournament = await createTournamentStartingAt(addDays(new Date(), 1));
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1)],
		});

		const response = await callMutation(
			() => mutations.unregister(tournament.id),
			{ user: users.id(1) },
		);

		expect(
			(response as unknown as Response).headers.get("X-Revalidate")?.split(","),
		).toEqual(
			expect.arrayContaining([
				calendarQueries.calendarWeek.key,
				frontPageQueries.showcaseTournaments.key,
			]),
		);
	});
});

describe("upsertTeam", () => {
	const TAKEN_NAME = "Taken Name";

	const openTournamentWithTeam = async () => {
		const [owner] = await UserFactory.createMany(1);
		const tournament = await TournamentFactory.create({
			authorId: owner.id,
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: { name: TAKEN_NAME, prefersNotToHost: 0, teamId: null },
			memberUserIds: [owner.id],
		});

		return tournament.id;
	};

	const registerPickup = (tournamentId: number, pickUpName: string) =>
		callMutation(
			() =>
				mutations.upsertTeam({
					tournamentId,
					teamId: null,
					pickUpName,
					logo: null,
					prefersNotToHost: false,
				}),
			{ user: "regular" },
		);

	test("registers a pickup team with the user as its owner", async () => {
		await UserFactory.createRegular({ friendCode: "1234-5678-9012" });
		const tournamentId = await openTournamentWithTeam();

		await registerPickup(tournamentId, "Fresh Team");

		const tournament = await tournamentFromDB(tournamentId);
		expect(tournament.ownedTeamByUser({ id: REGULAR_USER_TEST_ID })?.name).toBe(
			"Fresh Team",
		);
	});

	test("answers a name another team uses with a field error", async () => {
		await UserFactory.createRegular();
		const tournamentId = await openTournamentWithTeam();

		const answer = await registerPickup(tournamentId, TAKEN_NAME);

		expect(answer).toEqual({
			fieldErrors: { pickUpName: "forms:errors.regTeamNameTaken" },
		});
		expect((await tournamentFromDB(tournamentId)).ctx.teams).toHaveLength(1);
	});
});
