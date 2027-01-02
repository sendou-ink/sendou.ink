import { beforeEach, describe, expect, test } from "vitest";
import { instantToSeconds } from "~/db/database-time";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentLFGTeamFactory from "~/db/seed/factories/TournamentLFGTeamFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { databaseTimestampToInstant } from "~/utils/dates";
import { withUserId } from "~/utils/Test";
import * as TournamentLFGRepository from "./TournamentLFGRepository.server";

const users = UserFactory.pool();

const createTournament = () =>
	TournamentFactory.create({ authorId: users.id(1) });

const createPlaceholder = (tournamentId: number, userId: number) =>
	TournamentLFGTeamFactory.create({ tournamentId, userId });

const startLooking = (teamId: number) =>
	TournamentLFGRepository.startLooking({ teamId });

const isStayAsSub = async (tournamentId: number, userId: number) => {
	const groups =
		await TournamentLFGRepository.findLookingTeamsByTournamentId(tournamentId);
	const member = groups
		.flatMap((group) => group.members)
		.find((groupMember) => groupMember.id === userId);

	return Boolean(member?.isStayAsSub);
};

/** A registered team in the queue whose owner, the first member, turned on stay as sub. */
const createLookingTeamStayingAsSub = async (args: {
	tournamentId: number;
	memberUserIds: number[];
}) => {
	const team = await TournamentTeamFactory.create(args, { isLooking: true });
	await withUserId(args.memberUserIds[0], () =>
		TournamentLFGRepository.updateOwnStayAsSub({
			teamId: team.id,
			value: true,
		}),
	);

	return team;
};

const chatRoomIdOf = async (teamId: number) => {
	const row = await db
		.selectFrom("TournamentTeam")
		.select("chatRoomId")
		.where("id", "=", teamId)
		.executeTakeFirstOrThrow();

	return row.chatRoomId;
};

const mergeTeams = (args: {
	survivingTeamId: number;
	otherTeamId: number;
	maxGroupSize: number;
	requireInGameNames?: boolean;
}) =>
	TournamentLFGRepository.mergeTeams({
		requireInGameNames: false,
		...args,
	});

describe("insertPlaceholderTeam", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("creates a placeholder team with owner member", async () => {
		const tournament = await createTournament();
		const team = await TournamentLFGRepository.insertPlaceholderTeam({
			tournamentId: tournament.id,
			userId: users.id(1),
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);

		expect(groups).toHaveLength(1);
		expect(groups[0].id).toBe(team.id);
	});

	test("owner has OWNER role", async () => {
		const tournament = await createTournament();
		await TournamentLFGRepository.insertPlaceholderTeam({
			tournamentId: tournament.id,
			userId: users.id(1),
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		const members = groups[0].members;

		expect(members[0].role).toBe("OWNER");
	});
});

describe("findLookingTeamsByTournamentId", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("returns looking teams for given tournament", async () => {
		const tournament = await createTournament();
		await createPlaceholder(tournament.id, users.id(1));
		await createPlaceholder(tournament.id, users.id(2));

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);

		expect(groups).toHaveLength(2);
	});

	test("returns empty array when no looking teams exist", async () => {
		const tournament = await createTournament();

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);

		expect(groups).toHaveLength(0);
	});

	test("returns groups with member data", async () => {
		const tournament = await createTournament();
		await createPlaceholder(tournament.id, users.id(1));

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		const members = groups[0].members;

		expect(members[0].id).toBe(users.id(1));
		expect(members[0].username).toBeDefined();
		expect(members[0].role).toBe("OWNER");
	});

	test("does not return teams from other tournaments", async () => {
		const tournament1 = await createTournament();
		const tournament2 = await createTournament();
		await createPlaceholder(tournament1.id, users.id(1));
		await createPlaceholder(tournament2.id, users.id(2));

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament1.id,
		);

		expect(groups).toHaveLength(1);
	});
});

describe("insertLike", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("adds a like between two teams", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await TournamentLFGRepository.insertLike({
			likerTeamId: team1.id,
			targetTeamId: team2.id,
		});

		const likes = await TournamentLFGRepository.findAllLikesByTeamId(team1.id);

		expect(likes.given).toHaveLength(1);
		expect(likes.given[0].teamId).toBe(team2.id);
	});

	test("duplicate like does not throw", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await TournamentLFGRepository.insertLike({
			likerTeamId: team1.id,
			targetTeamId: team2.id,
		});
		await TournamentLFGRepository.insertLike({
			likerTeamId: team1.id,
			targetTeamId: team2.id,
		});

		const likes = await TournamentLFGRepository.findAllLikesByTeamId(team1.id);

		expect(likes.given).toHaveLength(1);
	});
});

describe("deleteLike", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("removes the like", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await TournamentLFGRepository.insertLike({
			likerTeamId: team1.id,
			targetTeamId: team2.id,
		});
		await TournamentLFGRepository.deleteLike({
			likerTeamId: team1.id,
			targetTeamId: team2.id,
		});

		const likes = await TournamentLFGRepository.findAllLikesByTeamId(team1.id);

		expect(likes.given).toHaveLength(0);
	});
});

describe("findAllLikesByTeamId", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("separates likes into given and received", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));
		const team3 = await createPlaceholder(tournament.id, users.id(3));

		await TournamentLFGRepository.insertLike({
			likerTeamId: team1.id,
			targetTeamId: team2.id,
		});
		await TournamentLFGRepository.insertLike({
			likerTeamId: team3.id,
			targetTeamId: team1.id,
		});

		const likes = await TournamentLFGRepository.findAllLikesByTeamId(team1.id);

		expect(likes.given).toHaveLength(1);
		expect(likes.given[0].teamId).toBe(team2.id);
		expect(likes.received).toHaveLength(1);
		expect(likes.received[0].teamId).toBe(team3.id);
	});

	test("returns empty given/received when no likes", async () => {
		const tournament = await createTournament();
		const team = await createPlaceholder(tournament.id, users.id(1));

		const likes = await TournamentLFGRepository.findAllLikesByTeamId(team.id);

		expect(likes.given).toHaveLength(0);
		expect(likes.received).toHaveLength(0);
	});
});

describe("startLooking", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("a 2+ member team already has its chat room from registering", async () => {
		const tournament = await createTournament();
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1), users.id(2)],
		});

		const chatRoomId = await chatRoomIdOf(team.id);
		expect(await startLooking(team.id)).toEqual([]);

		const room = await db
			.selectFrom("ChatRoom")
			.selectAll()
			.where("id", "=", chatRoomId!)
			.executeTakeFirstOrThrow();
		expect(room.type).toBe("TOURNAMENT_TEAM");
	});

	test("creates no chat room when team has only 1 member", async () => {
		const tournament = await createTournament();
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1)],
		});

		expect(await startLooking(team.id)).toEqual([]);
		expect(await chatRoomIdOf(team.id)).toBeNull();
	});

	test("reuses the existing chat room if already set", async () => {
		const tournament = await createTournament();
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1), users.id(2)],
		});

		await startLooking(team.id);
		const first = await chatRoomIdOf(team.id);
		await startLooking(team.id);

		expect(await chatRoomIdOf(team.id)).toBe(first);
	});
});

describe("mergeTeams", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("merges two teams, other team is deleted", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 4,
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);

		expect(groups).toHaveLength(1);
		expect(groups[0].id).toBe(team1.id);
		const members = groups[0].members;
		expect(members).toHaveLength(2);
	});

	test("demotes other team's OWNER to MANAGER", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 4,
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		const members = groups[0].members;
		const user2Member = members.find((m) => m.id === users.id(2));

		expect(user2Member?.role).toBe("MANAGER");
	});

	test("throws when merged size exceeds maxGroupSize", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await expect(
			mergeTeams({
				survivingTeamId: team1.id,
				otherTeamId: team2.id,
				maxGroupSize: 1,
			}),
		).rejects.toThrow("Group has too many members after merge");
	});

	test("stops looking when merged team reaches max capacity", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 2,
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);

		expect(groups).toHaveLength(0);
	});

	test("clears stay as sub when merged team reaches max capacity", async () => {
		const tournament = await createTournament();
		const team1 = await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: users.id(1),
			isStayAsSub: true,
		});
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 2,
		});

		const member = await db
			.selectFrom("TournamentTeamMember")
			.select("isStayAsSub")
			.where("tournamentTeamId", "=", team1.id)
			.where("userId", "=", users.id(1))
			.executeTakeFirstOrThrow();

		expect(member.isStayAsSub).toBe(0);
	});

	test("survivor gets a chat room when merged size is 2+", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 4,
		});

		expect(await chatRoomIdOf(team1.id)).toEqual(expect.any(Number));
	});

	test("returns every member of the merged team", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		const roomsChangedUserIds = await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 4,
		});

		expect(roomsChangedUserIds.sort(byId)).toEqual(
			[users.id(1), users.id(2)].sort(byId),
		);
	});

	test("fills in the in-game names of merged members when required", async () => {
		const tournament = await createTournament();
		const playerOne = await UserFactory.create({
			profile: { inGameName: "Player#1111" },
		});
		const playerTwo = await UserFactory.create({
			profile: { inGameName: "Player#2222" },
		});
		const team1 = await createPlaceholder(tournament.id, playerOne.id);
		const team2 = await createPlaceholder(tournament.id, playerTwo.id);

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 4,
			requireInGameNames: true,
		});

		const members = await db
			.selectFrom("TournamentTeamMember")
			.select("inGameName")
			.where("tournamentTeamId", "=", team1.id)
			.execute();
		expect(new Set(members.map((member) => member.inGameName))).toEqual(
			new Set(["Player#1111", "Player#2222"]),
		);
	});

	test("deletes the other team's chat room", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(2), users.id(3)],
		});
		await startLooking(team2.id);

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 4,
		});

		// the loser's room is gone; only the survivor's (possibly reusing the freed rowid) remains
		const rooms = await db.selectFrom("ChatRoom").select("id").execute();
		expect(rooms).toHaveLength(1);
		expect(rooms[0].id).toBe(await chatRoomIdOf(team1.id));
	});

	test("clears likes on surviving team after merge", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));
		const team3 = await createPlaceholder(tournament.id, users.id(3));

		await TournamentLFGRepository.insertLike({
			likerTeamId: team1.id,
			targetTeamId: team3.id,
		});
		await TournamentLFGRepository.insertLike({
			likerTeamId: team3.id,
			targetTeamId: team1.id,
		});

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 4,
		});

		const likes = await TournamentLFGRepository.findAllLikesByTeamId(team1.id);

		expect(likes.given).toHaveLength(0);
		expect(likes.received).toHaveLength(0);
	});

	test("resets createdAt of merged-in members so they sort after survivors", async () => {
		const tournament = await createTournament();
		const team1 = await createPlaceholder(tournament.id, users.id(1));
		const team2 = await createPlaceholder(tournament.id, users.id(2));

		// user 2 was looking before user 1 (older createdAt); the column defaults in SQL and the table
		// has no id for `backdate` to key on
		// biome-ignore lint/plugin: no production write sets the timestamp
		await db
			.updateTable("TournamentTeamMember")
			.set({ createdAt: databaseTimestampToInstant(1000) })
			.where("tournamentTeamId", "=", team2.id)
			.where("userId", "=", users.id(2))
			.execute();

		await mergeTeams({
			survivingTeamId: team1.id,
			otherTeamId: team2.id,
			maxGroupSize: 4,
		});

		const mergedMember = await db
			.selectFrom("TournamentTeamMember")
			.select("createdAt")
			.where("tournamentTeamId", "=", team1.id)
			.where("userId", "=", users.id(2))
			.executeTakeFirstOrThrow();

		expect(instantToSeconds(mergedMember.createdAt)).toBeGreaterThan(1000);
	});
});

describe("updateTeamNote", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("sets and clears a team note", async () => {
		const tournament = await createTournament();
		const team = await createPlaceholder(tournament.id, users.id(1));

		await TournamentLFGRepository.updateTeamNote({
			teamId: team.id,
			value: "Looking for support",
		});

		let groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		expect(groups[0].note).toBe("Looking for support");

		await TournamentLFGRepository.updateTeamNote({
			teamId: team.id,
			value: null,
		});

		groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		expect(groups[0].note).toBeNull();
	});
});

describe("updateMemberRole", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("changes role from REGULAR to MANAGER", async () => {
		const tournament = await createTournament();
		const team = await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [users.id(1), users.id(2)],
			},
			{ isLooking: true },
		);

		await TournamentLFGRepository.updateMemberRole({
			userId: users.id(2),
			teamId: team.id,
			role: "MANAGER",
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);
		const members = groups[0].members;
		const user2Member = members.find((m) => m.id === users.id(2));

		expect(user2Member?.role).toBe("MANAGER");
	});

	test("throws when attempting to set OWNER role", () => {
		expect(() =>
			TournamentLFGRepository.updateMemberRole({
				userId: users.id(1),
				teamId: 1,
				role: "OWNER",
			}),
		).toThrow("Can't set role to OWNER with this function");
	});
});

describe("updateOwnStayAsSub", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("toggles isStayAsSub on/off", async () => {
		const tournament = await createTournament();
		const team = await createPlaceholder(tournament.id, users.id(1));

		await withUserId(users.id(1), () =>
			TournamentLFGRepository.updateOwnStayAsSub({
				teamId: team.id,
				value: true,
			}),
		);

		expect(await isStayAsSub(tournament.id, users.id(1))).toBe(true);

		await withUserId(users.id(1), () =>
			TournamentLFGRepository.updateOwnStayAsSub({
				teamId: team.id,
				value: false,
			}),
		);

		expect(await isStayAsSub(tournament.id, users.id(1))).toBe(false);
	});
});

describe("leaveLfg", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("deletes placeholder team when last member leaves", async () => {
		const tournament = await createTournament();
		await createPlaceholder(tournament.id, users.id(1));

		await TournamentLFGRepository.leaveLfg({
			userId: users.id(1),
			tournamentId: tournament.id,
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);

		expect(groups).toHaveLength(0);
	});

	test("sets isLooking=0 for non-placeholder team", async () => {
		const tournament = await createTournament();

		const team = await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [users.id(1)] },
			{ isLooking: true },
		);

		await TournamentLFGRepository.leaveLfg({
			userId: users.id(1),
			tournamentId: tournament.id,
		});

		const groups = await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.id,
		);

		expect(groups).toHaveLength(0);

		const teamRow = await db
			.selectFrom("TournamentTeam")
			.select("isLooking")
			.where("id", "=", team.id)
			.executeTakeFirstOrThrow();

		expect(teamRow.isLooking).toBe(0);
	});
});

describe("findSubGroups", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("returns only the placeholders of players who stay as sub", async () => {
		const tournament = await createTournament();
		const subPost = await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: users.id(1),
			isStayAsSub: true,
			lfgNote: "Free all day",
		});
		await createPlaceholder(tournament.id, users.id(2));

		const subGroups = await TournamentLFGRepository.findSubGroups(
			tournament.id,
		);

		expect(subGroups).toHaveLength(1);
		expect(subGroups[0].id).toBe(subPost.id);
		expect(subGroups[0].message).toBe("Free all day");
	});

	test("returns a registered team of one whose player stays as sub", async () => {
		const tournament = await createTournament();
		const team = await createLookingTeamStayingAsSub({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1)],
		});

		const subGroups = await TournamentLFGRepository.findSubGroups(
			tournament.id,
		);

		expect(subGroups.map((group) => group.id)).toEqual([team.id]);
	});

	test("leaves out a registered team of two even if its owner stays as sub", async () => {
		const tournament = await createTournament();
		await createLookingTeamStayingAsSub({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1), users.id(2)],
		});

		const subGroups = await TournamentLFGRepository.findSubGroups(
			tournament.id,
		);

		expect(subGroups).toEqual([]);
	});
});

describe("isOnSubList", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	const isOnSubList = (tournamentId: number, userId: number) =>
		TournamentLFGRepository.isOnSubList({ tournamentId, userId });

	test("is true for a player whose placeholder stays as sub", async () => {
		const tournament = await createTournament();
		await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: users.id(1),
			isStayAsSub: true,
		});

		expect(await isOnSubList(tournament.id, users.id(1))).toBe(true);
	});

	test("is false for a placeholder that doesn't stay as sub", async () => {
		const tournament = await createTournament();
		await createPlaceholder(tournament.id, users.id(1));

		expect(await isOnSubList(tournament.id, users.id(1))).toBe(false);
	});

	test("is false for a sub of another tournament", async () => {
		const tournament = await createTournament();
		const otherTournament = await createTournament();
		await TournamentLFGTeamFactory.create({
			tournamentId: otherTournament.id,
			userId: users.id(1),
			isStayAsSub: true,
		});

		expect(await isOnSubList(tournament.id, users.id(1))).toBe(false);
	});

	test("is false on a registered team of two even if staying as sub", async () => {
		const tournament = await createTournament();
		await createLookingTeamStayingAsSub({
			tournamentId: tournament.id,
			memberUserIds: [users.id(1), users.id(2)],
		});

		expect(await isOnSubList(tournament.id, users.id(1))).toBe(false);
	});
});

describe("findAllOpenLfgStartingBetween", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	const viewerId = () => users.id(3);
	const inMinutes = (minutes: number) =>
		Temporal.Now.instant().add({ minutes });

	const tournamentWithLookingGroup = async (
		overrides: Partial<Parameters<typeof TournamentFactory.create>[0]> = {},
	) => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
			startTimes: [inMinutes(30)],
			...overrides,
		});
		await createPlaceholder(tournament.id, users.id(2));

		return tournament;
	};

	const openIds = async () =>
		(
			await TournamentLFGRepository.findAllOpenLfgStartingBetween({
				userId: viewerId(),
				startsAfter: inMinutes(0),
				startsBefore: inMinutes(60),
				limit: 10,
			})
		).map((tournament) => tournament.id);

	test("lists a tournament starting in the window with a group looking, counting the players looking", async () => {
		const tournament = await tournamentWithLookingGroup();
		await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [users.id(4), users.id(5)],
			},
			{ isLooking: true },
		);

		const [listed] =
			await TournamentLFGRepository.findAllOpenLfgStartingBetween({
				userId: viewerId(),
				startsAfter: inMinutes(0),
				startsBefore: inMinutes(60),
				limit: 10,
			});

		expect(listed.id).toBe(tournament.id);
		expect(listed.lookingPlayerCount).toBe(3);
	});

	test("lists a tournament whose registration closes exactly at the start", async () => {
		const startsAt = inMinutes(30);
		const tournament = await tournamentWithLookingGroup({
			startTimes: [startsAt],
			regClosesAt: startsAt,
		});

		expect(await openIds()).toEqual([tournament.id]);
	});

	test.each([
		{ why: "starts later", overrides: { startTimes: [inMinutes(120)] } },
		{
			why: "registration closes early",
			overrides: { regClosesAt: inMinutes(10) },
		},
		{ why: "LFG disabled", overrides: { enableSubs: false } },
		{ why: "invitational", overrides: { isInvitational: true } },
		{ why: "test tournament", overrides: { isTest: true } },
		{ why: "draft", overrides: { isDraft: true } },
		{ why: "already started", overrides: { startTimes: [inMinutes(-10)] } },
	])("leaves out a tournament that $why", async ({ overrides }) => {
		await tournamentWithLookingGroup(overrides);

		expect(await openIds()).toEqual([]);
	});

	test("leaves out a league", async () => {
		const tournament = await TournamentFactory.create(
			{ authorId: users.id(1), startTimes: [inMinutes(30)] },
			{ isLeague: true },
		);
		await createPlaceholder(tournament.id, users.id(2));

		expect(await openIds()).toEqual([]);
	});

	test("leaves out a finalized tournament", async () => {
		const tournament = await TournamentFactory.createPlayed(
			{
				authorId: users.id(1),
				startTimes: [inMinutes(30)],
				minMembersPerTeam: 1,
			},
			{ teamRosters: [[users.id(4)], [users.id(5)]], playedOut: "all" },
		);
		await createPlaceholder(tournament.id, users.id(2));

		expect(await openIds()).toEqual([]);
	});

	test("leaves out a tournament nobody is looking in", async () => {
		await TournamentFactory.create({
			authorId: users.id(1),
			startTimes: [inMinutes(30)],
		});

		expect(await openIds()).toEqual([]);
	});

	test("leaves out a tournament the user is registered to", async () => {
		const tournament = await tournamentWithLookingGroup();
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [viewerId()],
		});

		expect(await openIds()).toEqual([]);
	});
});

const byId = (a: number, b: number) => a - b;
