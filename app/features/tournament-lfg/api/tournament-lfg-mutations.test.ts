import { addDays, subDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as SavedCalendarEventFactory from "~/db/seed/factories/SavedCalendarEventFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentLFGTeamFactory from "~/db/seed/factories/TournamentLFGTeamFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as SavedCalendarEventRepository from "~/features/tournament/SavedCalendarEventRepository.server";
import * as adminMutations from "~/features/tournament-admin/api/tournament-admin-mutations";
import {
	tournamentSharedCached,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
} from "~/utils/Test";
import * as TournamentLFGRepository from "../TournamentLFGRepository.server";
import * as mutations from "./tournament-lfg-mutations";

const users = UserFactory.pool();

const inAWeek = () => dateToDatabaseTimestamp(addDays(new Date(), 7));

const createOpenTournament = (
	args: Partial<Parameters<typeof TournamentFactory.create>[0]> = {},
) =>
	TournamentFactory.create({
		authorId: users.id(1),
		startTimes: [inAWeek()],
		...args,
	});

/** Two registered teams (users 1-2 and 3-4) and a started bracket, registration closed as the start time has passed. */
const createStartedTournament = async () => {
	const tournament = await TournamentFactory.create({ authorId: users.id(1) });
	await TournamentTeamFactory.create(
		{ tournamentId: tournament.id, memberUserIds: [users.id(1), users.id(2)] },
		{ isCheckedIn: true },
	);
	await TournamentTeamFactory.create(
		{ tournamentId: tournament.id, memberUserIds: [users.id(3), users.id(4)] },
		{ isCheckedIn: true },
	);
	await TournamentFactory.startBracket(tournament.id);

	return tournament;
};

/** A placeholder of `likerUserId` that has liked the placeholder of `likedUserId`. */
const createLikedPair = async ({
	tournamentId,
	likedUserId,
	likerUserId,
}: {
	tournamentId: number;
	likedUserId: number;
	likerUserId: number;
}) => {
	const liked = await TournamentLFGTeamFactory.create({
		tournamentId,
		userId: likedUserId,
	});
	const liker = await TournamentLFGTeamFactory.create(
		{ tournamentId, userId: likerUserId },
		{ likedTeamIds: [liked.id] },
	);

	return { liked, liker };
};

const memberCountsOfGroups = async (tournamentId: number) =>
	(await TournamentLFGRepository.findLookingTeamsByTournamentId(tournamentId))
		.map((group) => group.members.length)
		.sort((a, b) => a - b);

const accept = ({
	tournamentId,
	userId,
	targetTeamId,
}: {
	tournamentId: number;
	userId: number;
	targetTeamId: number;
}) =>
	callMutationAnswer(
		() => mutations.acceptGroup({ tournamentId, targetTeamId }),
		{ user: userId },
	);

describe("likeGroup", () => {
	beforeEach(async () => {
		await users.create(6);
	});

	test("errors after the tournament has started", async () => {
		const tournament = await createStartedTournament();
		const own = await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: users.id(5),
		});
		const target = await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: users.id(6),
		});

		assertResponseErrored(
			await callMutationAnswer(
				() =>
					mutations.likeGroup({
						tournamentId: tournament.id,
						targetTeamId: target.id,
					}),
				{ user: users.id(5) },
			),
		);

		expect(
			(await TournamentLFGRepository.findAllLikesByTeamId(own.id)).given,
		).toHaveLength(0);
	});
});

describe("acceptGroup", () => {
	beforeEach(async () => {
		await users.create(6);
	});

	test("merges two groups while registration is open", async () => {
		const tournament = await createOpenTournament();
		const { liker } = await createLikedPair({
			tournamentId: tournament.id,
			likedUserId: users.id(1),
			likerUserId: users.id(2),
		});

		await accept({
			tournamentId: tournament.id,
			userId: users.id(1),
			targetTeamId: liker.id,
		});

		expect(await memberCountsOfGroups(tournament.id)).toEqual([2]);
	});

	test("errors after the tournament has started and leaves the groups as they were", async () => {
		const tournament = await createStartedTournament();
		const { liker } = await createLikedPair({
			tournamentId: tournament.id,
			likedUserId: users.id(5),
			likerUserId: users.id(6),
		});

		assertResponseErrored(
			await accept({
				tournamentId: tournament.id,
				userId: users.id(5),
				targetTeamId: liker.id,
			}),
		);

		expect(await memberCountsOfGroups(tournament.id)).toEqual([1, 1]);
	});

	test("errors after registration has closed", async () => {
		const tournament = await createOpenTournament({
			regClosesAt: dateToDatabaseTimestamp(subDays(new Date(), 1)),
		});
		const { liker } = await createLikedPair({
			tournamentId: tournament.id,
			likedUserId: users.id(1),
			likerUserId: users.id(2),
		});

		assertResponseErrored(
			await accept({
				tournamentId: tournament.id,
				userId: users.id(1),
				targetTeamId: liker.id,
			}),
		);

		expect(await memberCountsOfGroups(tournament.id)).toEqual([1, 1]);
	});

	test("merging a placeholder into a registered team unsaves the tournament only for the players who joined", async () => {
		const tournament = await createOpenTournament();
		const registeredTeam = await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [users.id(1), users.id(2)],
			},
			{ isLooking: true },
		);
		const placeholder = await TournamentLFGTeamFactory.create(
			{ tournamentId: tournament.id, userId: users.id(3) },
			{ likedTeamIds: [registeredTeam.id] },
		);
		for (const userId of [users.id(1), users.id(3)]) {
			await SavedCalendarEventFactory.create({
				userId,
				tournamentId: tournament.id,
			});
		}

		await accept({
			tournamentId: tournament.id,
			userId: users.id(1),
			targetTeamId: placeholder.id,
		});

		const isSaved = (userId: number) =>
			SavedCalendarEventRepository.isSaved({
				userId,
				tournamentId: tournament.id,
			});
		expect(await memberCountsOfGroups(tournament.id)).toEqual([3]);
		expect(await isSaved(users.id(3))).toBe(false);
		expect(await isSaved(users.id(1))).toBe(true);
	});

	test("does not merge away a team that has checked in", async () => {
		const tournament = await createOpenTournament();
		const ownTeam = await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [users.id(1), users.id(2)],
			},
			{ isLooking: true },
		);
		const checkedInTeam = await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [users.id(3), users.id(4)],
			},
			{ isLooking: true, isCheckedIn: true, likedTeamIds: [ownTeam.id] },
		);

		assertResponseErrored(
			await accept({
				tournamentId: tournament.id,
				userId: users.id(1),
				targetTeamId: checkedInTeam.id,
			}),
			"checked in",
		);

		expect(await memberCountsOfGroups(tournament.id)).toEqual([2, 2]);
	});

	test("errors when a member has no friend code", async () => {
		const tournament = await createOpenTournament();
		const withoutFriendCode = await UserFactory.create({ friendCode: null });
		const { liker } = await createLikedPair({
			tournamentId: tournament.id,
			likedUserId: users.id(1),
			likerUserId: withoutFriendCode.id,
		});

		assertResponseErrored(
			await accept({
				tournamentId: tournament.id,
				userId: users.id(1),
				targetTeamId: liker.id,
			}),
			"no friend code",
		);

		expect(await memberCountsOfGroups(tournament.id)).toEqual([1, 1]);
	});

	test("errors when a member has no in-game name and the tournament requires one", async () => {
		const tournament = await createOpenTournament({ requireInGameNames: true });
		const withInGameName = await UserFactory.create({
			profile: { inGameName: "Player#1234" },
		});
		const withoutInGameName = await UserFactory.create({ profile: null });
		const { liker } = await createLikedPair({
			tournamentId: tournament.id,
			likedUserId: withInGameName.id,
			likerUserId: withoutInGameName.id,
		});

		assertResponseErrored(
			await accept({
				tournamentId: tournament.id,
				userId: withInGameName.id,
				targetTeamId: liker.id,
			}),
			"no in-game name",
		);

		expect(await memberCountsOfGroups(tournament.id)).toEqual([1, 1]);
	});
});

describe("joinQueue", () => {
	const joinQueue = (tournamentId: number, userId: number) =>
		callMutationAnswer(
			() => mutations.joinQueue({ tournamentId, note: null, stayAsSub: false }),
			{ user: userId },
		);

	beforeEach(async () => {
		await users.create(4);
	});

	test("errors for a registered team after the tournament has started", async () => {
		const tournament = await createStartedTournament();

		assertResponseErrored(await joinQueue(tournament.id, users.id(1)));

		expect(await memberCountsOfGroups(tournament.id)).toEqual([]);
	});

	test("errors for a solo player without a friend code", async () => {
		const tournament = await createOpenTournament();
		const withoutFriendCode = await UserFactory.create({ friendCode: null });

		assertResponseErrored(
			await joinQueue(tournament.id, withoutFriendCode.id),
			"no friend code",
		);

		expect(await memberCountsOfGroups(tournament.id)).toEqual([]);
	});

	test("errors for a solo player without an in-game name when the tournament requires one", async () => {
		const tournament = await createOpenTournament({ requireInGameNames: true });
		const withoutInGameName = await UserFactory.create({ profile: null });

		assertResponseErrored(
			await joinQueue(tournament.id, withoutInGameName.id),
			"no in-game name",
		);

		expect(await memberCountsOfGroups(tournament.id)).toEqual([]);
	});
});

describe("sub post of a player left in the queue when registration closed", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	const organizerId = () => users.id(1);
	const playerId = () => users.id(2);

	const subPostUserIds = async (tournamentId: number) =>
		(await TournamentLFGRepository.findSubGroups(tournamentId)).flatMap(
			(group) => group.members.map((member) => member.id),
		);

	/** Registration closed as the start time has passed, the player's placeholder without stay as sub left over. */
	const createTournamentWithLeftoverPlaceholder = async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});
		await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: playerId(),
		});

		return tournament;
	};

	test("deleting the sub post the player added removes it", async () => {
		const tournament = await createTournamentWithLeftoverPlaceholder();
		await callMutation(
			() =>
				mutations.addSub({ tournamentId: tournament.id, message: "can sub" }),
			{ user: playerId() },
		);
		expect(await subPostUserIds(tournament.id)).toEqual([playerId()]);

		await callMutation(
			() =>
				mutations.deleteSub({
					tournamentId: tournament.id,
					userId: playerId(),
				}),
			{ user: playerId() },
		);

		expect(await subPostUserIds(tournament.id)).toEqual([]);
	});

	test("deleting the sub post an organizer added removes it", async () => {
		const tournament = await createTournamentWithLeftoverPlaceholder();
		await callMutation(
			() =>
				mutations.addSubForUser({
					tournamentId: tournament.id,
					userId: playerId(),
					message: "can sub",
				}),
			{ user: organizerId() },
		);
		expect(await subPostUserIds(tournament.id)).toEqual([playerId()]);

		await callMutation(
			() =>
				mutations.deleteSub({
					tournamentId: tournament.id,
					userId: playerId(),
				}),
			{ user: organizerId() },
		);

		expect(await subPostUserIds(tournament.id)).toEqual([]);
	});
});

describe("sub post of a registered team of one", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	const captainId = () => users.id(5);

	const subPostUserIds = async (tournamentId: number) =>
		(await TournamentLFGRepository.findSubGroups(tournamentId)).flatMap(
			(group) => group.members.map((member) => member.id),
		);

	/** Registration open, the captain's team of one in the queue with stay as sub on. */
	const createTeamOfOneStayingAsSub = async (
		args: Partial<Parameters<typeof TournamentFactory.create>[0]> = {},
	) => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
			...args,
		});
		await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [captainId()] },
			{ isLooking: true },
		);
		await callMutation(
			() =>
				mutations.setStayAsSub({
					tournamentId: tournament.id,
					stayAsSub: true,
				}),
			{ user: captainId() },
		);

		return tournament;
	};

	test("the captain staying as sub is listed as a sub", async () => {
		const tournament = await createTeamOfOneStayingAsSub();

		expect(await subPostUserIds(tournament.id)).toEqual([captainId()]);
	});

	test("deleting the sub post after a bracket started removes it", async () => {
		const tournament = await createTeamOfOneStayingAsSub();
		await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [users.id(1), users.id(2)],
			},
			{ isCheckedIn: true },
		);
		await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [users.id(3), users.id(4)],
			},
			{ isCheckedIn: true },
		);
		await TournamentFactory.startBracket(tournament.id);
		expect(await subPostUserIds(tournament.id)).toEqual([captainId()]);

		await callMutation(
			() =>
				mutations.deleteSub({
					tournamentId: tournament.id,
					userId: captainId(),
				}),
			{ user: captainId() },
		);

		expect(await subPostUserIds(tournament.id)).toEqual([]);
	});

	test("the captain can't turn on stay as sub once registration closed ahead of the start", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
			startTimes: [inAWeek()],
			regClosesAt: dateToDatabaseTimestamp(subDays(new Date(), 1)),
		});
		await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [captainId()] },
			{ isLooking: true },
		);

		assertResponseErrored(
			await callMutationAnswer(
				() =>
					mutations.setStayAsSub({
						tournamentId: tournament.id,
						stayAsSub: true,
					}),
				{ user: captainId() },
			),
		);
		expect(await subPostUserIds(tournament.id)).toEqual([]);
	});
});

describe("addSubForUser", () => {
	const TEAM_COUNT = 4;

	beforeEach(async () => {
		await users.create(TEAM_COUNT + 2);
	});

	const organizerId = () => users.id(TEAM_COUNT + 1);
	const teamlessPlayerId = () => users.id(TEAM_COUNT + 2);

	const subPostUserIds = async (tournamentId: number) =>
		(await TournamentLFGRepository.findSubGroups(tournamentId)).flatMap(
			(group) => group.members.map((member) => member.id),
		);

	/** One player teams of users 1-4 and a started bracket, enough of them that one dropping out leaves matches to play. */
	const createStartedTournamentOfSoloTeams = async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
		});
		const teamIds: number[] = [];
		for (const userId of users.ids(TEAM_COUNT)) {
			const team = await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
			teamIds.push(team.id);
		}
		await TournamentFactory.startBracket(tournament.id);

		return { tournament, teamIds };
	};

	const addSubFor = (tournamentId: number, userId: number) =>
		callMutationAnswer(
			() =>
				mutations.addSubForUser({ tournamentId, userId, message: "can sub" }),
			{ user: organizerId() },
		);

	test("adds a sub post once registration closed ahead of the start, when the player can't themselves", async () => {
		const tournament = await createOpenTournament({
			authorId: organizerId(),
			regClosesAt: dateToDatabaseTimestamp(subDays(new Date(), 1)),
		});

		assertResponseErrored(
			await callMutationAnswer(
				() =>
					mutations.addSub({ tournamentId: tournament.id, message: "can sub" }),
				{ user: teamlessPlayerId() },
			),
		);
		expect(await subPostUserIds(tournament.id)).toEqual([]);

		await addSubFor(tournament.id, teamlessPlayerId());

		expect(await subPostUserIds(tournament.id)).toEqual([teamlessPlayerId()]);
	});

	test("errors for a player on a team still in the tournament", async () => {
		const { tournament } = await createStartedTournamentOfSoloTeams();

		assertResponseErrored(
			await addSubFor(tournament.id, users.id(1)),
			"User is already on a team",
		);

		expect(await subPostUserIds(tournament.id)).toEqual([]);
	});

	test("adds a sub post for a player whose team dropped out", async () => {
		const { tournament, teamIds } = await createStartedTournamentOfSoloTeams();
		await callMutation(
			() =>
				adminMutations.dropTeamOut({
					tournamentId: tournament.id,
					teamId: teamIds[0],
				}),
			{ user: organizerId() },
		);

		await addSubFor(tournament.id, users.id(1));

		expect(await subPostUserIds(tournament.id)).toEqual([users.id(1)]);
	});

	test("errors for a player who has a sub post already", async () => {
		const { tournament } = await createStartedTournamentOfSoloTeams();
		await addSubFor(tournament.id, teamlessPlayerId());

		assertResponseErrored(
			await addSubFor(tournament.id, teamlessPlayerId()),
			"User already has a sub post",
		);

		expect(await subPostUserIds(tournament.id)).toEqual([teamlessPlayerId()]);
	});
});

describe("group permissions", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	const ownerId = () => users.id(1);
	const memberId = () => users.id(2);

	/** A registered team of the owner and a regular member in the queue, and a placeholder it could invite. */
	const createGroups = async () => {
		const tournament = await createOpenTournament();
		const group = await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [ownerId(), memberId()] },
			{ isLooking: true },
		);
		const target = await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: users.id(3),
		});

		return { tournament, group, target };
	};

	const like = (tournamentId: number, targetTeamId: number, userId: number) =>
		callMutation(() => mutations.likeGroup({ tournamentId, targetTeamId }), {
			user: userId,
		});
	const giveManager = (tournamentId: number) =>
		callMutation(
			() => mutations.giveManager({ tournamentId, userId: memberId() }),
			{ user: ownerId() },
		);
	const leaveGroup = (tournamentId: number, userId: number) =>
		callMutation(() => mutations.leaveGroup({ tournamentId }), {
			user: userId,
		});

	test("a regular member can't invite for the group", async () => {
		const { tournament, group, target } = await createGroups();

		await expect(
			like(tournament.id, target.id, memberId()),
		).rejects.toMatchObject({ status: 403 });

		expect(
			(await TournamentLFGRepository.findAllLikesByTeamId(group.id)).given,
		).toHaveLength(0);
	});

	test("a member the owner made a manager can invite for the group", async () => {
		const { tournament, group, target } = await createGroups();

		await giveManager(tournament.id);
		await like(tournament.id, target.id, memberId());

		expect(
			(await TournamentLFGRepository.findAllLikesByTeamId(group.id)).given,
		).toEqual([{ teamId: target.id }]);
	});

	test("the owner can't give up their own role", async () => {
		const { tournament } = await createGroups();

		const response = await callMutationAnswer(
			() =>
				mutations.giveManager({
					tournamentId: tournament.id,
					userId: ownerId(),
				}),
			{ user: ownerId() },
		);

		assertResponseErrored(response, "Can't change your own role");
	});

	test("a regular member can't take the team out of the queue", async () => {
		const { tournament, group, target } = await createGroups();
		await like(tournament.id, target.id, ownerId());

		await expect(leaveGroup(tournament.id, memberId())).rejects.toMatchObject({
			status: 403,
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		expect(groups.map((g) => g.id)).toContain(group.id);
		expect(
			(await TournamentLFGRepository.findAllLikesByTeamId(group.id)).given,
		).toEqual([{ teamId: target.id }]);
	});

	test("a regular member can't take the team out of the queue by deleting their sub post", async () => {
		const { tournament, group } = await createGroups();

		assertResponseErrored(
			await callMutationAnswer(
				() =>
					mutations.deleteSub({
						tournamentId: tournament.id,
						userId: memberId(),
					}),
				{ user: memberId() },
			),
		);

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		expect(groups.map((g) => g.id)).toContain(group.id);
	});

	test("a manager takes the team out of the queue", async () => {
		const { tournament, group } = await createGroups();

		await giveManager(tournament.id);
		await leaveGroup(tournament.id, memberId());

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		expect(groups.map((g) => g.id)).not.toContain(group.id);
	});

	test("only the owner edits the group's note", async () => {
		const { tournament } = await createGroups();
		const updateNote = (note: string, userId: number) =>
			callMutation(
				() => mutations.updateGroupNote({ tournamentId: tournament.id, note }),
				{ user: userId },
			);

		await expect(
			updateNote("From the member", memberId()),
		).rejects.toMatchObject({ status: 403 });
		await updateNote("From the owner", ownerId());

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		expect(groups.map((group) => group.note)).toContain("From the owner");
	});
});

describe("the tournament's cached data", () => {
	const captainId = () => users.id(1);
	const looseId = () => users.id(3);

	beforeEach(async () => {
		await users.create(4);
	});

	const createTournamentWithTeam = async () => {
		const tournament = await createOpenTournament();
		const team = await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [captainId(), users.id(2)],
			},
			{ isLooking: true },
		);

		return { tournament, team };
	};

	test("outlives a sub post, which is not part of it", async () => {
		const { tournament } = await createTournamentWithTeam();
		const cached = await tournamentSharedCached(tournament.id);

		await callMutation(
			() =>
				mutations.addSub({ tournamentId: tournament.id, message: "Hi there" }),
			{ user: users.id(4) },
		);

		expect(
			await TournamentLFGRepository.findSubGroups(tournament.id),
		).toHaveLength(1);
		expect(await tournamentSharedCached(tournament.id)).toBe(cached);
	});

	test("has the new members of a registered team that merged", async () => {
		const { tournament, team } = await createTournamentWithTeam();
		await TournamentLFGTeamFactory.create(
			{ tournamentId: tournament.id, userId: looseId() },
			{ likedTeamIds: [team.id] },
		);
		const teamIdOfLoosePlayer = async () =>
			(await tournamentSharedCached(tournament.id)).teamMemberOfByUser({
				id: looseId(),
			})?.id;
		expect(await teamIdOfLoosePlayer()).toBeUndefined();

		const likes = await TournamentLFGRepository.findAllLikesByTeamId(team.id);
		await accept({
			tournamentId: tournament.id,
			userId: captainId(),
			targetTeamId: likes.received[0].teamId,
		});

		expect(await teamIdOfLoosePlayer()).toBe(team.id);
	});

	test("has the new role of a registered team's member", async () => {
		const { tournament, team } = await createTournamentWithTeam();
		const role = async () =>
			(await tournamentTeamsFullCached({ tournamentId: tournament.id }))
				.find(({ id }) => id === team.id)
				?.members.find(({ userId }) => userId === users.id(2))?.role;
		expect(await role()).toBe("REGULAR");

		await callMutation(
			() =>
				mutations.giveManager({
					tournamentId: tournament.id,
					userId: users.id(2),
				}),
			{ user: captainId() },
		);

		expect(await role()).toBe("MANAGER");
	});
});
