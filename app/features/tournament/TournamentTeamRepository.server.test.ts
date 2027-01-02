import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import type { TournamentSettings } from "~/db/tables-json";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { invariant } from "~/utils/invariant";
import { withUserId } from "~/utils/Test";
import * as TournamentTeamRepository from "./TournamentTeamRepository.server";

const TEAM_COUNT = 4;
const NOT_PLAYED_MATCH_ID = -1;

/** Pools of two teams each, followed by a final between the two pool winners. */
const POOLS_TO_FINAL: TournamentSettings["bracketProgression"] = [
	{
		name: "Pools",
		type: "round_robin",
		requiresCheckIn: false,
		settings: { teamsPerGroup: 2 },
	},
	{
		name: "Final",
		type: "single_elimination",
		requiresCheckIn: false,
		settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
		sources: [{ bracketIdx: 0, placements: [1] }],
	},
];

const POOL_MAPS: TournamentFactory.RoundMaps = {
	count: 1,
	type: "BEST_OF",
	list: [{ mode: "SZ", stageId: 1 }],
};
const FINAL_MAPS: TournamentFactory.RoundMaps = {
	count: 1,
	type: "BEST_OF",
	list: [{ mode: "TC", stageId: 2 }],
};

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const ownerId = () => users.id(2);
const memberId = () => users.id(3);
const anotherMemberId = () => users.id(4);

const membersByTeamId = (tournamentTeamId: number) =>
	db
		.selectFrom("TournamentTeamMember")
		.select([
			"TournamentTeamMember.userId",
			"TournamentTeamMember.role",
			"TournamentTeamMember.isOrganizerAdded",
		])
		.where("TournamentTeamMember.tournamentTeamId", "=", tournamentTeamId)
		.execute();

const teamCountOf = async (tournamentId: number) =>
	(
		await db
			.selectFrom("TournamentTeam")
			.select("TournamentTeam.id")
			.where("TournamentTeam.tournamentId", "=", tournamentId)
			.execute()
	).length;

const tournamentNameOf = async (userId: number) =>
	(
		await db
			.selectFrom("User")
			.select("User.tournamentName")
			.where("User.id", "=", userId)
			.executeTakeFirstOrThrow()
	).tournamentName;

const roleOf = (
	members: Array<{ userId: number; role: string }>,
	userId: number,
) => members.find((teamMember) => teamMember.userId === userId)?.role;

describe("TournamentTeamRepository", () => {
	beforeEach(async () => {
		await users.create(4);
	});

	describe("upsertRegistration", () => {
		test("gives a new team's members their roles", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});

			await withUserId(organizerId(), () =>
				TournamentTeamRepository.upsertRegistration({
					tournamentId: tournament.id,
					name: "Team Olive",
					teamId: null,
					avatarImgId: null,
					ownerUserId: ownerId(),
					ownerChange: null,
					membersToAdd: [ownerId(), memberId(), anotherMemberId()],
					membersToRemove: [],
					inGameNameUpdates: [],
					tournamentNameUpdates: [],
				}),
			);

			const team = await db
				.selectFrom("TournamentTeam")
				.select("TournamentTeam.id")
				.where("TournamentTeam.tournamentId", "=", tournament.id)
				.executeTakeFirstOrThrow();

			const members = await membersByTeamId(team.id);

			expect(members).toHaveLength(3);
			expect(roleOf(members, ownerId())).toBe("OWNER");
			expect(roleOf(members, memberId())).toBe("REGULAR");
			expect(roleOf(members, anotherMemberId())).toBe("REGULAR");
		});

		test("added members of an existing team don't take the owner role", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});

			await withUserId(organizerId(), () =>
				TournamentTeamRepository.upsertRegistration({
					tournamentTeamId: team.id,
					tournamentId: tournament.id,
					name: "Team Olive",
					teamId: null,
					avatarImgId: null,
					ownerUserId: ownerId(),
					ownerChange: null,
					membersToAdd: [memberId(), anotherMemberId()],
					membersToRemove: [],
					inGameNameUpdates: [],
					tournamentNameUpdates: [],
				}),
			);

			const members = await membersByTeamId(team.id);

			expect(members).toHaveLength(3);
			expect(roleOf(members, ownerId())).toBe("OWNER");
			expect(roleOf(members, memberId())).toBe("REGULAR");
			expect(roleOf(members, anotherMemberId())).toBe("REGULAR");
		});

		test("marks added members as organizer added", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});

			await withUserId(organizerId(), () =>
				TournamentTeamRepository.upsertRegistration({
					tournamentId: tournament.id,
					name: "Team Olive",
					teamId: null,
					avatarImgId: null,
					ownerUserId: ownerId(),
					ownerChange: null,
					membersToAdd: [ownerId(), memberId()],
					membersToRemove: [],
					inGameNameUpdates: [],
					tournamentNameUpdates: [],
				}),
			);

			const team = await db
				.selectFrom("TournamentTeam")
				.select("TournamentTeam.id")
				.where("TournamentTeam.tournamentId", "=", tournament.id)
				.executeTakeFirstOrThrow();

			const members = await membersByTeamId(team.id);

			expect(members.every((teamMember) => teamMember.isOrganizerAdded)).toBe(
				true,
			);
		});

		test("updates tournament names of members", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});

			const { appliedTournamentNameChanges } = await withUserId(
				organizerId(),
				() =>
					TournamentTeamRepository.upsertRegistration({
						tournamentId: tournament.id,
						name: "Team Olive",
						teamId: null,
						avatarImgId: null,
						ownerUserId: ownerId(),
						ownerChange: null,
						membersToAdd: [ownerId(), memberId()],
						membersToRemove: [],
						inGameNameUpdates: [],
						tournamentNameUpdates: [
							{ userId: ownerId(), tournamentName: "Sendou" },
							{ userId: memberId(), tournamentName: null },
						],
					}),
			);

			expect(appliedTournamentNameChanges).toEqual([
				{
					userId: ownerId(),
					previousTournamentName: null,
					tournamentName: "Sendou",
				},
			]);
			expect(await tournamentNameOf(ownerId())).toBe("Sendou");
			expect(await tournamentNameOf(memberId())).toBeNull();
		});

		test("logs a tournament name change in the audit log", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});

			await withUserId(organizerId(), () =>
				TournamentTeamRepository.upsertRegistration({
					tournamentId: tournament.id,
					name: "Team Olive",
					teamId: null,
					avatarImgId: null,
					ownerUserId: ownerId(),
					ownerChange: null,
					membersToAdd: [ownerId()],
					membersToRemove: [],
					inGameNameUpdates: [],
					tournamentNameUpdates: [
						{ userId: ownerId(), tournamentName: "Sendou" },
					],
				}),
			);

			const events = await db
				.selectFrom("TournamentAuditLog")
				.select([
					"TournamentAuditLog.actorUserId",
					"TournamentAuditLog.subjectUserId",
					"TournamentAuditLog.metadata",
				])
				.where("TournamentAuditLog.type", "=", "UPDATE_TOURNAMENT_NAME")
				.execute();

			expect(events).toHaveLength(1);
			expect(events[0].actorUserId).toBe(organizerId());
			expect(events[0].subjectUserId).toBe(ownerId());
			expect(events[0].metadata?.tournamentName).toBe("Sendou");
		});

		test("does not touch a tournament name that did not change", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});

			const upsert = (tournamentName: string) =>
				withUserId(organizerId(), () =>
					TournamentTeamRepository.upsertRegistration({
						tournamentTeamId: team.id,
						tournamentId: tournament.id,
						name: "Team Olive",
						teamId: null,
						avatarImgId: null,
						ownerUserId: ownerId(),
						ownerChange: null,
						membersToAdd: [],
						membersToRemove: [],
						inGameNameUpdates: [],
						tournamentNameUpdates: [{ userId: ownerId(), tournamentName }],
					}),
				);

			await upsert("Sendou");
			const { appliedTournamentNameChanges } = await upsert("Sendou");

			expect(appliedTournamentNameChanges).toEqual([]);

			const events = await db
				.selectFrom("TournamentAuditLog")
				.select("TournamentAuditLog.id")
				.where("TournamentAuditLog.type", "=", "UPDATE_TOURNAMENT_NAME")
				.execute();

			expect(events).toHaveLength(1);
		});

		test("creates players without an account, one of them the owner", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			const captain = { name: "Mika", inGameName: "Mika#2817" };

			await withUserId(organizerId(), () =>
				TournamentTeamRepository.upsertRegistration({
					tournamentId: tournament.id,
					name: "Walk-ins",
					teamId: null,
					avatarImgId: null,
					ownerUserId: captain,
					ownerChange: null,
					membersToAdd: [],
					membersToRemove: [],
					newPlaceholders: [captain, { name: "Juno", inGameName: null }],
					inGameNameUpdates: [],
					tournamentNameUpdates: [],
				}),
			);

			const members = await db
				.selectFrom("TournamentTeamMember")
				.innerJoin("User", "User.id", "TournamentTeamMember.userId")
				.innerJoin(
					"TournamentTeam",
					"TournamentTeam.id",
					"TournamentTeamMember.tournamentTeamId",
				)
				.select([
					"User.username",
					"User.inGameName",
					"User.isPlaceholder",
					"User.discordId",
					"TournamentTeamMember.role",
				])
				.where("TournamentTeam.tournamentId", "=", tournament.id)
				.orderBy("User.username", "asc")
				.execute();

			expect(members).toEqual([
				{
					username: "Juno",
					inGameName: null,
					isPlaceholder: 1,
					discordId: null,
					role: "REGULAR",
				},
				{
					username: "Mika",
					inGameName: "Mika#2817",
					isPlaceholder: 1,
					discordId: null,
					role: "OWNER",
				},
			]);
		});

		test("hands the owner role to a new player without an account", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});
			const newCaptain = { name: "Mika", inGameName: null };

			await withUserId(organizerId(), () =>
				TournamentTeamRepository.upsertRegistration({
					tournamentTeamId: team.id,
					tournamentId: tournament.id,
					name: "Team Olive",
					teamId: null,
					avatarImgId: null,
					ownerUserId: newCaptain,
					ownerChange: { oldOwnerId: ownerId(), newOwnerId: newCaptain },
					membersToAdd: [],
					membersToRemove: [],
					newPlaceholders: [newCaptain],
					inGameNameUpdates: [],
					tournamentNameUpdates: [],
				}),
			);

			const members = await membersByTeamId(team.id);
			const owner = members.find((teamMember) => teamMember.role === "OWNER");

			expect(members).toHaveLength(2);
			expect(owner?.userId).not.toBe(ownerId());
		});

		test("renames only a player without an account", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			const placeholder = await UserFactory.createPlaceholder({ name: "Mika" });
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [placeholder.id, ownerId()],
				team: { name: "Walk-ins", prefersNotToHost: 0, teamId: null },
			});

			await withUserId(organizerId(), () =>
				TournamentTeamRepository.upsertRegistration({
					tournamentTeamId: team.id,
					tournamentId: tournament.id,
					name: "Walk-ins",
					teamId: null,
					avatarImgId: null,
					ownerUserId: placeholder.id,
					ownerChange: null,
					membersToAdd: [],
					membersToRemove: [],
					placeholderRenames: [
						{ userId: placeholder.id, name: "Mikaela" },
						{ userId: ownerId(), name: "Renamed" },
					],
					inGameNameUpdates: [],
					tournamentNameUpdates: [],
				}),
			);

			const usernames = await db
				.selectFrom("User")
				.select("User.username")
				.where("User.id", "in", [placeholder.id, ownerId()])
				.orderBy("User.id", "asc")
				.execute();

			expect(usernames.map((user) => user.username)).toContain("Mikaela");
			expect(usernames.map((user) => user.username)).not.toContain("Renamed");
		});
	});

	describe("insert", () => {
		test("returns null when the owner is already on a team of the tournament", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});

			const result = await withUserId(ownerId(), () =>
				TournamentTeamRepository.insert({
					team: { name: "Team Teal", prefersNotToHost: 0, teamId: null },
					userId: ownerId(),
					tournamentId: tournament.id,
				}),
			);

			expect(result).toBeNull();
			expect(await teamCountOf(tournament.id)).toBe(1);
		});

		test("creates the team when the owner is only on a team of another tournament", async () => {
			const otherTournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			await TournamentTeamFactory.create({
				tournamentId: otherTournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});

			const result = await withUserId(ownerId(), () =>
				TournamentTeamRepository.insert({
					team: { name: "Team Teal", prefersNotToHost: 0, teamId: null },
					userId: ownerId(),
					tournamentId: tournament.id,
				}),
			);

			expect(result).not.toBeNull();
		});
	});

	describe("join", () => {
		test("returns null when the user is already on another team of the tournament", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [memberId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Teal", prefersNotToHost: 0, teamId: null },
			});

			const result = await withUserId(memberId(), () =>
				TournamentTeamRepository.join({
					newTeamId: team.id,
					userId: memberId(),
				}),
			);

			expect(result).toBeNull();
			expect(
				(await membersByTeamId(team.id)).map((member) => member.userId),
			).toEqual([ownerId()]);
		});

		test("adds a user already on another team of the tournament when allowed", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [memberId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Teal", prefersNotToHost: 0, teamId: null },
			});

			await withUserId(organizerId(), () =>
				TournamentTeamRepository.join({
					newTeamId: team.id,
					userId: memberId(),
					isOrganizerAdded: true,
					allowOtherTeamMembership: true,
				}),
			);

			expect(
				(await membersByTeamId(team.id)).map((member) => member.userId),
			).toContain(memberId());
		});

		test.each([
			{ why: "joins past a not checked-in team", isCheckedIn: false },
			{ why: "returns null for a checked-in team", isCheckedIn: true },
		])("ignoring not checked-in teams $why", async ({ isCheckedIn }) => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			await TournamentTeamFactory.create(
				{
					tournamentId: tournament.id,
					memberUserIds: [memberId()],
					team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
				},
				{ isCheckedIn },
			);
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Teal", prefersNotToHost: 0, teamId: null },
			});

			const result = await withUserId(memberId(), () =>
				TournamentTeamRepository.join({
					newTeamId: team.id,
					userId: memberId(),
					ignoreNotCheckedInTeams: true,
				}),
			);

			expect(result === null).toBe(isCheckedIn);
		});

		test("joining on your own is not marked as organizer added", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});

			await withUserId(memberId(), () =>
				TournamentTeamRepository.join({
					newTeamId: team.id,
					userId: memberId(),
				}),
			);

			const members = await membersByTeamId(team.id);

			expect(
				members.find((teamMember) => teamMember.userId === memberId())
					?.isOrganizerAdded,
			).toBe(0);
		});
	});

	describe("deleteById", () => {
		test("returns the members who lost the team's chat room", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			const team = await TournamentTeamFactory.create(
				{
					tournamentId: tournament.id,
					memberUserIds: [ownerId(), memberId()],
					team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
				},
				{ isLooking: true },
			);

			const roomsChangedUserIds = await withUserId(organizerId(), () =>
				TournamentTeamRepository.deleteById(team.id),
			);

			expect(roomsChangedUserIds.sort(byId)).toEqual(
				[ownerId(), memberId()].sort(byId),
			);
		});

		test("returns nobody when the team had no chat room", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			const team = await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				team: { name: "Team Olive", prefersNotToHost: 0, teamId: null },
			});

			expect(
				await withUserId(organizerId(), () =>
					TournamentTeamRepository.deleteById(team.id),
				),
			).toEqual([]);
		});
	});

	describe("findAllRegistrationsByUserIds", () => {
		const WINDOW_STARTS_AT = Temporal.Instant.from("2023-11-14T22:13:20Z");
		const WINDOW_ENDS_AT = WINDOW_STARTS_AT.add({ hours: 7 * 24 });

		const registerAt = async (startTime: Temporal.Instant) => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
				startTimes: [startTime],
			});
			await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId(), memberId()],
			});

			return tournament.id;
		};

		const registrationsInWindow = (excludeTournamentId?: number) =>
			TournamentTeamRepository.findAllRegistrationsByUserIds({
				userIds: [memberId()],
				startsAt: WINDOW_STARTS_AT,
				endsAt: WINDOW_ENDS_AT,
				excludeTournamentId,
			});

		test("leaves out the registrations starting outside the window", async () => {
			await registerAt(WINDOW_STARTS_AT.add({ hours: 24 }));
			await registerAt(WINDOW_STARTS_AT.subtract({ hours: 24 }));
			await registerAt(WINDOW_ENDS_AT.add({ hours: 24 }));

			const registrations = await registrationsInWindow();

			expect(registrations).toHaveLength(1);
			expect(registrations[0].userId).toBe(memberId());
			expect(registrations[0].startsAt).toEqual(
				WINDOW_STARTS_AT.add({ hours: 24 }),
			);
		});

		test("leaves out the excluded tournament", async () => {
			const excludedTournamentId = await registerAt(
				WINDOW_STARTS_AT.add({ hours: 24 }),
			);
			await registerAt(WINDOW_STARTS_AT.add({ hours: 2 * 24 }));

			const registrations = await registrationsInWindow(excludedTournamentId);

			expect(registrations).toHaveLength(1);
			expect(registrations[0].startsAt).toEqual(
				WINDOW_STARTS_AT.add({ hours: 2 * 24 }),
			);
		});

		test("returns nothing when no user ids are given", async () => {
			await registerAt(WINDOW_STARTS_AT.add({ hours: 24 }));

			expect(
				await TournamentTeamRepository.findAllRegistrationsByUserIds({
					userIds: [],
					startsAt: WINDOW_STARTS_AT,
					endsAt: WINDOW_ENDS_AT,
				}),
			).toEqual([]);
		});
	});

	describe("findRecentlyPlayedMapsByIds", () => {
		test("leaves out the games of the match the maps are resolved for", async () => {
			// an in-progress set's map list is regenerated when its cache entry is lost, so counting its
			// own games as recently played would change the maps left to play under the teams
			const players = await UserFactory.createMany(TEAM_COUNT);
			const tournament = await TournamentFactory.createPlayed(
				{
					authorId: organizerId(),
					bracketProgression: POOLS_TO_FINAL,
					minMembersPerTeam: 1,
				},
				{
					teamRosters: players.map((player) => [player.id]),
					playedOut: 0,
					maps: POOL_MAPS,
				},
			);
			const [final] = await TournamentFactory.playOut(tournament.id, 1, {
				maps: FINAL_MAPS,
			});

			const recentMaps =
				await TournamentTeamRepository.findRecentlyPlayedMapsByIds({
					teamIds: [final.winnerTeamId, final.loserTeamId],
					excludeMatchId: final.id,
				});

			expect(recentMaps).toEqual([
				[{ mode: "SZ", stageId: 1 }],
				[{ mode: "SZ", stageId: 1 }],
			]);
		});

		test("lists each map once, most recently played first, however many players played it", async () => {
			const players = await UserFactory.createMany(TEAM_COUNT * 2);
			const tournament = await TournamentFactory.createPlayed(
				{
					authorId: organizerId(),
					bracketProgression: POOLS_TO_FINAL,
					minMembersPerTeam: 2,
				},
				{
					teamRosters: R.chunk(
						players.map((player) => player.id),
						2,
					),
					playedOut: 0,
					maps: POOL_MAPS,
				},
			);
			const [final] = await TournamentFactory.playOut(tournament.id, 1, {
				maps: FINAL_MAPS,
			});

			const [winnerMaps] =
				await TournamentTeamRepository.findRecentlyPlayedMapsByIds({
					teamIds: [final.winnerTeamId, final.loserTeamId],
					excludeMatchId: NOT_PLAYED_MATCH_ID,
				});

			expect(winnerMaps).toEqual([
				{ mode: "TC", stageId: 2 },
				{ mode: "SZ", stageId: 1 },
			]);
		});
	});

	describe("isPickupAvatarImgId", () => {
		test("tells a team's pickup logo apart from an image no team uses", async () => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});
			await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [ownerId()],
				hasAvatar: true,
			});
			const unusedImage = await ImageFactory.create({
				submitterUserId: ownerId(),
			});
			const pickupAvatarImgId = (
				await db
					.selectFrom("TournamentTeam")
					.select("TournamentTeam.avatarImgId")
					.where("TournamentTeam.tournamentId", "=", tournament.id)
					.executeTakeFirstOrThrow()
			).avatarImgId;
			invariant(pickupAvatarImgId, "Expected the team to have a logo");

			expect(
				await TournamentTeamRepository.isPickupAvatarImgId(pickupAvatarImgId),
			).toBe(true);
			expect(
				await TournamentTeamRepository.isPickupAvatarImgId(unusedImage.id),
			).toBe(false);
		});
	});
});

describe("TournamentTeamRepository.insertFakeTeams", () => {
	beforeEach(async () => {
		await users.create(1);
		await UserFactory.createFakePlayerPool();
	});

	const insertFakeTeams = (
		args: Partial<
			Parameters<typeof TournamentTeamRepository.insertFakeTeams>[0]
		> & {
			tournamentId: number;
		},
	) =>
		withUserId(organizerId(), () =>
			TournamentTeamRepository.insertFakeTeams({
				count: 2,
				membersPerTeam: 4,
				mapPool: null,
				isCheckedIn: false,
				...args,
			}),
		);

	const fakeTeamsOf = (tournamentId: number) =>
		db
			.selectFrom("TournamentTeam")
			.select(["TournamentTeam.id", "TournamentTeam.name"])
			.where("TournamentTeam.tournamentId", "=", tournamentId)
			.execute();

	const membersOfTournament = (tournamentId: number) =>
		db
			.selectFrom("TournamentTeamMember")
			.innerJoin(
				"TournamentTeam",
				"TournamentTeam.id",
				"TournamentTeamMember.tournamentTeamId",
			)
			.innerJoin("User", "User.id", "TournamentTeamMember.userId")
			.select([
				"TournamentTeamMember.userId",
				"TournamentTeamMember.tournamentTeamId",
				"TournamentTeamMember.role",
				"User.isFakePlayer",
			])
			.where("TournamentTeam.tournamentId", "=", tournamentId)
			.execute();

	test.each([1, 2, 4])(
		"gives every team %i fake players, the first of them its owner",
		async (membersPerTeam) => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
			});

			const teamIds = await insertFakeTeams({
				tournamentId: tournament.id,
				count: 3,
				membersPerTeam,
			});

			const members = await membersOfTournament(tournament.id);
			expect(teamIds).toHaveLength(3);
			for (const teamId of teamIds) {
				const teamMembers = members.filter(
					(member) => member.tournamentTeamId === teamId,
				);
				expect(teamMembers).toHaveLength(membersPerTeam);
				expect(teamMembers.every((member) => member.isFakePlayer)).toBe(true);
				expect(teamMembers.filter((member) => member.role === "OWNER")).toEqual(
					[
						expect.objectContaining({
							userId: Math.min(...teamMembers.map((member) => member.userId)),
						}),
					],
				);
			}
		},
	);

	test("never reuses a fake player within a tournament but does across tournaments", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const otherTournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		await insertFakeTeams({ tournamentId: tournament.id, count: 3 });
		await insertFakeTeams({ tournamentId: tournament.id, count: 2 });
		await insertFakeTeams({ tournamentId: otherTournament.id, count: 1 });

		const userIds = (await membersOfTournament(tournament.id)).map(
			(member) => member.userId,
		);
		expect(userIds).toHaveLength(20);
		expect(new Set(userIds).size).toBe(20);

		const otherUserIds = (await membersOfTournament(otherTournament.id)).map(
			(member) => member.userId,
		);
		expect(otherUserIds.every((userId) => userIds.includes(userId))).toBe(true);
	});

	test("names the teams uniquely within the tournament", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		await insertFakeTeams({
			tournamentId: tournament.id,
			count: 64,
			membersPerTeam: 1,
		});

		const names = (await fakeTeamsOf(tournament.id)).map((team) => team.name);
		expect(new Set(names).size).toBe(64);
	});

	test("throws when the pool has too few fake players left", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		await expect(
			insertFakeTeams({ tournamentId: tournament.id, count: 257 }),
		).rejects.toThrow("Not enough fake players left");
		expect(await fakeTeamsOf(tournament.id)).toHaveLength(0);
	});

	test("gives each team the map pool drawn and checks it in when asked", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		const teamIds = await insertFakeTeams({
			tournamentId: tournament.id,
			mapPool: () =>
				new MapPool([
					{ mode: "SZ", stageId: 1 },
					{ mode: "TC", stageId: 2 },
				]),
			isCheckedIn: true,
		});

		const mapPools =
			await TournamentTeamRepository.findMapPoolsByTeamIds(teamIds);
		const tournamentData = await tournamentFromDB(tournament.id);
		for (const teamId of teamIds) {
			expect(mapPools.get(teamId)).toHaveLength(2);
			expect(tournamentData.teamById(teamId)?.checkIns).toHaveLength(1);
		}
	});

	test("leaves the teams without maps and unchecked otherwise", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		const teamIds = await insertFakeTeams({ tournamentId: tournament.id });

		const mapPools =
			await TournamentTeamRepository.findMapPoolsByTeamIds(teamIds);
		const tournamentData = await tournamentFromDB(tournament.id);
		expect(mapPools.size).toBe(0);
		for (const teamId of teamIds) {
			expect(tournamentData.teamById(teamId)?.checkIns).toHaveLength(0);
		}
	});
});

describe("TournamentTeamRepository.upsertRegistration of a fake team", () => {
	beforeEach(async () => {
		await users.create(1);
		await UserFactory.createFakePlayerPool();
	});

	test("leaves the shared fake player's name and tournament name alone", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const [teamId] = await TournamentTeamFactory.createFakeTeams({
			tournamentId: tournament.id,
			count: 1,
		});
		const [owner] = (await membersByTeamId(teamId)).filter(
			(member) => member.role === "OWNER",
		);
		const fakePlayerBefore = await db
			.selectFrom("User")
			.select(["User.username", "User.tournamentName"])
			.where("User.id", "=", owner.userId)
			.executeTakeFirstOrThrow();

		await withUserId(organizerId(), () =>
			TournamentTeamRepository.upsertRegistration({
				tournamentTeamId: teamId,
				tournamentId: tournament.id,
				name: "Renamed Fakes",
				teamId: null,
				avatarImgId: null,
				ownerUserId: owner.userId,
				ownerChange: null,
				membersToAdd: [],
				membersToRemove: [],
				placeholderRenames: [{ userId: owner.userId, name: "Alice" }],
				inGameNameUpdates: [],
				tournamentNameUpdates: [
					{ userId: owner.userId, tournamentName: "Alice" },
				],
			}),
		);

		expect(
			await db
				.selectFrom("User")
				.select(["User.username", "User.tournamentName"])
				.where("User.id", "=", owner.userId)
				.executeTakeFirstOrThrow(),
		).toEqual(fakePlayerBefore);
	});
});

describe("TournamentTeamRepository.deleteFakeTeams", () => {
	beforeEach(async () => {
		await users.create(2);
		await UserFactory.createFakePlayerPool();
	});

	test("deletes the teams of only fake players, keeping real ones and ones with a real member", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const otherTournament = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const realTeam = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(2)],
		});
		await TournamentTeamFactory.createFakeTeams({
			tournamentId: tournament.id,
			count: 2,
		});
		const lastFakePlayer = await db
			.selectFrom("User")
			.select("User.id")
			.where("User.isFakePlayer", "=", 1)
			.orderBy("User.id", "desc")
			.executeTakeFirstOrThrow();
		const mixedTeam = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [lastFakePlayer.id, organizerId()],
		});
		await TournamentTeamFactory.createFakeTeams({
			tournamentId: otherTournament.id,
			count: 2,
		});

		const deletedCount = await withUserId(organizerId(), () =>
			TournamentTeamRepository.deleteFakeTeams(tournament.id),
		);

		expect(deletedCount).toBe(2);
		const remainingIds = (
			await db
				.selectFrom("TournamentTeam")
				.select("TournamentTeam.id")
				.where("TournamentTeam.tournamentId", "=", tournament.id)
				.execute()
		).map((team) => team.id);
		expect(remainingIds.sort(byId)).toEqual(
			[realTeam.id, mixedTeam.id].sort(byId),
		);
		expect(await teamCountOf(otherTournament.id)).toBe(2);
	});
});

const byId = (a: number, b: number) => a - b;
