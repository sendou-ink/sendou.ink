import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { actAs } from "~/db/seed/core/actAs";
import * as ApiTokenFactory from "~/db/seed/factories/ApiTokenFactory";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as ModActionLogFactory from "~/db/seed/factories/ModActionLogFactory";
import * as PlusSuggestionFactory from "~/db/seed/factories/PlusSuggestionFactory";
import * as PlusVoteFactory from "~/db/seed/factories/PlusVoteFactory";
import * as PrivateUserNoteFactory from "~/db/seed/factories/PrivateUserNoteFactory";
import * as SkillFactory from "~/db/seed/factories/SkillFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentStreamerFactory from "~/db/seed/factories/TournamentStreamerFactory";
import * as TournamentStreamViewerCountFactory from "~/db/seed/factories/TournamentStreamViewerCountFactory";
import * as TrophyFactory from "~/db/seed/factories/TrophyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as XRankPlacementFactory from "~/db/seed/factories/XRankPlacementFactory";
import { db } from "~/db/sql";
import * as ApiRepository from "~/features/api/ApiRepository.server";
import { SPLATOON_3_XP_BADGE_VALUES } from "~/features/badges/badges-constants";
import * as BanStatus from "~/features/ban/core/BanStatus";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import * as HelpdeskRepository from "~/features/helpdesk/HelpdeskRepository.server";
import { userIdsToIdentifier } from "~/features/mmr/mmr-utils";
import { lastCompletedVotingMonth } from "~/features/plus-voting/core/voting-time";
import * as PlusVotingRepository from "~/features/plus-voting/PlusVotingRepository.server";
import {
	PLUS_DOWNVOTE,
	PLUS_UPVOTE,
} from "~/features/plus-voting/plus-voting-constants";
import { pinClockInsideSeason } from "~/features/sendouq/tests/season-clock";
import * as MapResults from "~/features/sendouq-match/core/MapResults";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { TEAM } from "~/features/team/team-constants";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import * as PlayerStatRepository from "../sendouq-match/PlayerStatRepository.server";
import * as AdminRepository from "./AdminRepository.server";

const PERMANENT = { isBannedPermanently: 1, bannedUntil: null };
/** Stored to the second. */
const until = (time: Temporal.Instant) => ({
	isBannedPermanently: 0,
	bannedUntil: time.round({ smallestUnit: "second", roundingMode: "floor" }),
});

const users = UserFactory.pool();

// the ban log records who banned by their Discord id
const createUsers = (count: number) =>
	users.create(count, (index) => ({ discordId: String(index) }));

describe("migrate", () => {
	let oldUserId: number;
	let newUserId: number;
	const teammateIds = () => users.ids(3);
	const opponentIds = () => users.ids(7).slice(3);

	pinClockInsideSeason();

	beforeEach(async () => {
		oldUserId = (await UserFactory.create()).id;
		newUserId = (await UserFactory.create()).id;
		await users.create(7);
	});

	const cancelReport = { reason: "No show", nominatedUserIds: [] };

	const insertOwnership = async (args: {
		trophyId: number;
		tournamentId: number;
		userId: number;
	}) => {
		// biome-ignore lint/plugin: awarding a trophy requires playing out a whole tournament; migrate only cares that the rows exist
		await db.insertInto("TrophyOwner").values(args).execute();
		// biome-ignore lint/plugin: special trophies are synced from X rank placements; migrate only cares that the rows exist
		await db
			.insertInto("SpecialTrophyOwner")
			.values({
				trophyId: args.trophyId,
				userId: args.userId,
				createdAt: Temporal.Now.instant(),
			})
			.execute();
	};

	const createPendingWithApprovals = async (args: {
		submitterUserId: number;
		managerId: number;
		approverUserIds: number[];
	}) => {
		const organization = await TournamentOrganizationFactory.create({
			ownerId: oldUserId,
		});

		return TrophyFactory.createPending(
			{
				organizationId: organization.id,
				submitterUserId: args.submitterUserId,
				managerId: args.managerId,
			},
			{ approverUserIds: args.approverUserIds },
		);
	};

	test("moves the new account's mod log entries, taken and received, to the remaining user", async () => {
		await ModActionLogFactory.create({
			actorUserId: newUserId,
			entry: { type: "UNBAN_USER", targetUserId: newUserId, metadata: null },
		});

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(null);

		const entries = await db
			.selectFrom("ModActionLog")
			.select(["actorUserId", "targetUserId"])
			.execute();
		expect(entries).toEqual([
			{ actorUserId: oldUserId, targetUserId: oldUserId },
		]);
	});

	test("moves the new account's earlier team memberships to the remaining user", async () => {
		const owner = await UserFactory.create();
		const team = await TeamFactory.create({
			memberUserIds: [owner.id, newUserId],
		});
		await TeamRepository.handleMemberLeaving({
			userId: newUserId,
			teamId: team.id,
		});
		await actAs(newUserId, () =>
			TeamRepository.insertOwnMembership({
				teamId: team.id,
				maxTeamsAllowed: TEAM.MAX_TEAM_COUNT_NON_PATRON,
			}),
		);
		await TeamRepository.handleMemberLeaving({
			userId: newUserId,
			teamId: team.id,
		});

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(null);

		const stints = await db
			.selectFrom("TeamMemberStint")
			.select("userId")
			.where("teamId", "=", team.id)
			.execute();
		expect(stints).toEqual([{ userId: oldUserId }]);
	});

	test("rejects a new user who has finished a SendouQ set", async () => {
		await SQMatchFactory.create(
			{
				alphaUserIds: [newUserId, ...teammateIds()],
				bravoUserIds: opponentIds(),
			},
			{ isConcluded: true },
		);

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(
			"new user has finished SendouQ sets",
		);
	});

	test("moves a canceled SendouQ set the new user requested the cancel of to the remaining user", async () => {
		const match = await SQMatchFactory.create(
			{
				alphaUserIds: [newUserId, ...teammateIds()],
				bravoUserIds: opponentIds(),
			},
			{
				reportedMapCount: 2,
				cancel: { requested: cancelReport, accepted: cancelReport },
			},
		);

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(null);

		const canceledMatch = await db
			.selectFrom("GroupMatch")
			.select("cancelRequestedByUserId")
			.where("id", "=", match.id)
			.executeTakeFirstOrThrow();
		expect(canceledMatch.cancelRequestedByUserId).toBe(oldUserId);
	});

	test("re-points trophy data to the remaining user", async () => {
		const trophy = await TrophyFactory.create({
			creatorId: newUserId,
			managerId: newUserId,
		});
		const tournament = await TournamentFactory.create({ authorId: oldUserId });
		await insertOwnership({
			trophyId: trophy.id,
			tournamentId: tournament.id,
			userId: newUserId,
		});
		await createPendingWithApprovals({
			submitterUserId: newUserId,
			managerId: newUserId,
			approverUserIds: [newUserId],
		});
		// biome-ignore lint/plugin: the creator is set when editing a pending trophy; migrate only cares that it is there
		await db
			.updateTable("PendingTrophy")
			.set({ creatorId: newUserId })
			.execute();

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(null);

		const migrated = await db
			.selectFrom("Trophy")
			.select(["creatorId", "managerId"])
			.where("id", "=", trophy.id)
			.executeTakeFirstOrThrow();
		expect(migrated).toEqual({
			creatorId: oldUserId,
			managerId: oldUserId,
		});

		expect(
			await db.selectFrom("TrophyOwner").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);
		expect(
			await db.selectFrom("SpecialTrophyOwner").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);

		const pending = await db
			.selectFrom("PendingTrophy")
			.select(["submitterUserId", "creatorId", "managerId"])
			.executeTakeFirstOrThrow();
		expect(pending).toEqual({
			submitterUserId: oldUserId,
			creatorId: oldUserId,
			managerId: oldUserId,
		});

		expect(
			await db.selectFrom("PendingTrophyApproval").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);
	});

	test("drops the migrated account's duplicate rows when both accounts own the same trophy", async () => {
		const trophy = await TrophyFactory.create({
			creatorId: oldUserId,
			managerId: oldUserId,
		});
		const tournament = await TournamentFactory.create({ authorId: oldUserId });
		for (const userId of [oldUserId, newUserId]) {
			await insertOwnership({
				trophyId: trophy.id,
				tournamentId: tournament.id,
				userId,
			});
		}
		await createPendingWithApprovals({
			submitterUserId: oldUserId,
			managerId: oldUserId,
			approverUserIds: [oldUserId, newUserId],
		});

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(null);

		expect(
			await db.selectFrom("TrophyOwner").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);
		expect(
			await db.selectFrom("SpecialTrophyOwner").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);
		expect(
			await db.selectFrom("PendingTrophyApproval").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);
	});

	test("re-points badge, streamer and stream viewer count data to the remaining user", async () => {
		const badge = await BadgeFactory.create(
			{ authorId: newUserId },
			{ ownerIds: [newUserId], managerIds: [newUserId] },
		);
		const tournament = await TournamentFactory.create({ authorId: oldUserId });
		await TournamentStreamerFactory.create({
			tournamentId: tournament.id,
			userId: newUserId,
		});
		await TournamentStreamViewerCountFactory.create({
			tournamentId: tournament.id,
			userId: newUserId,
		});

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(null);

		expect(
			await db
				.selectFrom("Badge")
				.select("authorId")
				.where("id", "=", badge.id)
				.executeTakeFirstOrThrow(),
		).toEqual({ authorId: oldUserId });
		expect(
			await db.selectFrom("BadgeManager").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);
		expect(
			await db
				.selectFrom("TournamentBadgeOwner")
				.select(["userId", "count"])
				.execute(),
		).toEqual([{ userId: oldUserId, count: 1 }]);
		expect(
			await db.selectFrom("TournamentStreamer").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);
		expect(
			await db
				.selectFrom("TournamentStreamViewerCount")
				.select("userId")
				.execute(),
		).toEqual([{ userId: oldUserId }]);
	});

	test("keeps the helpdesk posts of the merged account, the merge request among them", async () => {
		const { id: postId } = await HelpdeskPostFactory.create({
			authorId: newUserId,
			category: "MERGE_ACCOUNTS",
			fields: { oldUser: oldUserId },
		});

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(null);

		expect((await HelpdeskRepository.findById(postId))?.authorId).toBe(
			oldUserId,
		);
	});

	test("merges badge grants and drops duplicate manager rows when both accounts have the same badge", async () => {
		await BadgeFactory.create(null, {
			ownerIds: [oldUserId, newUserId, newUserId],
			managerIds: [oldUserId, newUserId],
		});

		expect(await AdminRepository.migrate({ newUserId, oldUserId })).toBe(null);

		expect(
			await db.selectFrom("BadgeManager").select("userId").execute(),
		).toEqual([{ userId: oldUserId }]);
		expect(
			await db
				.selectFrom("TournamentBadgeOwner")
				.select(["userId", "count"])
				.execute(),
		).toEqual([{ userId: oldUserId, count: 3 }]);
	});
});

describe("claimPlaceholder", () => {
	const claimerId = () => users.id(1);
	const opponentIds = () => users.ids(5).slice(1);
	const claimerTeammateIds = () => users.ids(8).slice(5);

	pinClockInsideSeason();

	beforeEach(async () => {
		await users.create(8);
	});

	/**
	 * Plays out and finalizes a tournament where a team of placeholders beats the opponents, returning the placeholders' ids.
	 * The fifth placeholder is a sub, so the team has an active roster of the first four.
	 */
	const playAsPlaceholders = async () => {
		const placeholderIds: number[] = [];
		for (let i = 0; i < 5; i++) {
			placeholderIds.push((await UserFactory.createPlaceholder()).id);
		}

		const tournament = await TournamentFactory.createPlayed(
			{ authorId: claimerId() },
			{ teamRosters: [placeholderIds, opponentIds()], playedOut: "all" },
		);

		return {
			placeholderIds,
			tournamentId: tournament.id,
			teamId: tournament.teams[0].id,
		};
	};

	const userRows = (
		table:
			| "TournamentTeamMember"
			| "TournamentResult"
			| "TournamentMatchGameResultParticipant"
			| "SeedingSkill",
		userId: number,
	) =>
		db
			.selectFrom(table)
			.select("userId")
			.where("userId", "=", userId)
			.execute();

	const soloSkills = (userId: number) =>
		db
			.selectFrom("Skill")
			.select(["Skill.id", "Skill.season", "Skill.tournamentId"])
			.where("Skill.userId", "=", userId)
			.orderBy("Skill.id")
			.execute();

	test("moves the placeholder's tournament history to the user and deletes the placeholder", async () => {
		const { placeholderIds, tournamentId, teamId } = await playAsPlaceholders();
		const [placeholderId, ...teammateIds] = placeholderIds.slice(0, 4);
		const [placeholderSkill] = await soloSkills(placeholderId);

		expect(
			await AdminRepository.claimPlaceholder({
				placeholderUserId: placeholderId,
				userId: claimerId(),
			}),
		).toEqual({ error: null, skillSeasons: [placeholderSkill.season] });

		for (const table of [
			"TournamentTeamMember",
			"TournamentResult",
			"TournamentMatchGameResultParticipant",
			"SeedingSkill",
		] as const) {
			expect(await userRows(table, placeholderId)).toEqual([]);
			expect((await userRows(table, claimerId())).length).toBeGreaterThan(0);
		}
		expect(await soloSkills(claimerId())).toEqual([placeholderSkill]);

		const teamSkills = await db
			.selectFrom("Skill")
			.select("Skill.identifier")
			.where("Skill.tournamentId", "=", tournamentId)
			.where("Skill.identifier", "is not", null)
			.execute();
		expect(new Set(teamSkills.map((skill) => skill.identifier))).toEqual(
			new Set([
				userIdsToIdentifier([claimerId(), ...teammateIds]),
				userIdsToIdentifier(opponentIds()),
			]),
		);

		const team = await db
			.selectFrom("TournamentTeam")
			.innerJoin("Tournament", "Tournament.id", "TournamentTeam.tournamentId")
			.select([
				"TournamentTeam.activeRosterUserIds",
				"Tournament.seedingSnapshot",
			])
			.where("TournamentTeam.id", "=", teamId)
			.executeTakeFirstOrThrow();
		expect(team.activeRosterUserIds).toEqual([claimerId(), ...teammateIds]);
		const snapshotMemberIds = team.seedingSnapshot?.teams
			.find((snapshotTeam) => snapshotTeam.teamId === teamId)
			?.members.map((member) => member.userId);
		expect(snapshotMemberIds).toContain(claimerId());
		expect(snapshotMemberIds).not.toContain(placeholderId);

		expect(
			await db
				.selectFrom("User")
				.select("id")
				.where("id", "=", placeholderId)
				.executeTakeFirst(),
		).toBeUndefined();
	});

	test("keeps the user's own skill of a season they both have skill in", async () => {
		const {
			placeholderIds: [placeholderId],
		} = await playAsPlaceholders();
		const [{ season }] = await soloSkills(placeholderId);
		await SkillFactory.create({ userId: claimerId(), season });
		const ownSkills = await soloSkills(claimerId());

		await AdminRepository.claimPlaceholder({
			placeholderUserId: placeholderId,
			userId: claimerId(),
		});

		expect(await soloSkills(claimerId())).toEqual(ownSkills);
	});

	test("adds up map results both have and moves the results against others", async () => {
		const {
			placeholderIds: [placeholderId],
		} = await playAsPlaceholders();
		const [opponentId] = opponentIds();
		await TournamentFactory.createPlayed(
			{ authorId: claimerId() },
			{
				teamRosters: [[claimerId(), ...claimerTeammateIds()], opponentIds()],
				playedOut: "all",
			},
		);

		const [{ season }] = await soloSkills(placeholderId);
		const mapWins = async (userId: number) =>
			MapResults.total(
				await PlayerStatRepository.findMapResultsByUserId({
					userId,
					seasons: [season],
				}),
			).wins;
		const setsAgainstOpponent = async (userId: number) => {
			const { enemies } = await PlayerStatRepository.findPlayerResultsByUserId({
				userId,
			});
			const { setWins, setLosses } = enemies.find(
				(enemy) => enemy.otherUserId === opponentId,
			)!;

			return { setWins, setLosses };
		};
		const expectedMapWins =
			(await mapWins(claimerId())) + (await mapWins(placeholderId));
		const ownSets = await setsAgainstOpponent(claimerId());
		const placeholderSets = await setsAgainstOpponent(placeholderId);

		await AdminRepository.claimPlaceholder({
			placeholderUserId: placeholderId,
			userId: claimerId(),
		});

		expect(await mapWins(claimerId())).toBe(expectedMapWins);
		expect(await setsAgainstOpponent(claimerId())).toEqual({
			setWins: ownSets.setWins + placeholderSets.setWins,
			setLosses: ownSets.setLosses + placeholderSets.setLosses,
		});
	});

	test("moves private notes about the placeholder to the user, keeping an author's own note about the user", async () => {
		const placeholder = await UserFactory.createPlaceholder();
		const [movedAuthorId, keptAuthorId] = opponentIds();
		await PrivateUserNoteFactory.create({
			authorId: movedAuthorId,
			targetId: placeholder.id,
			text: "moved",
		});
		await PrivateUserNoteFactory.create({
			authorId: keptAuthorId,
			targetId: placeholder.id,
			text: "dropped",
		});
		await PrivateUserNoteFactory.create({
			authorId: keptAuthorId,
			targetId: claimerId(),
			text: "kept",
		});
		await PrivateUserNoteFactory.create({
			authorId: claimerId(),
			targetId: placeholder.id,
			text: "about themselves",
		});

		await AdminRepository.claimPlaceholder({
			placeholderUserId: placeholder.id,
			userId: claimerId(),
		});

		const notes = await db
			.selectFrom("PrivateUserNote")
			.select(["authorId", "targetId", "text"])
			.orderBy("authorId")
			.execute();
		expect(notes).toEqual([
			{ authorId: movedAuthorId, targetId: claimerId(), text: "moved" },
			{ authorId: keptAuthorId, targetId: claimerId(), text: "kept" },
		]);
	});

	test("rejects a user who played the same tournament", async () => {
		const {
			placeholderIds: [placeholderId],
		} = await playAsPlaceholders();

		expect(
			await AdminRepository.claimPlaceholder({
				placeholderUserId: placeholderId,
				userId: opponentIds()[0],
			}),
		).toEqual({ error: "both played the same tournament" });
		expect((await userRows("TournamentResult", placeholderId)).length).toBe(1);
	});

	test.each([
		{
			why: "placeholder is a real user",
			args: () => ({ placeholderUserId: users.id(2), userId: claimerId() }),
			error: "placeholder is not a player without an account",
		},
		{
			why: "claimed by another placeholder",
			args: async () => ({
				placeholderUserId: (await UserFactory.createPlaceholder()).id,
				userId: (await UserFactory.createPlaceholder()).id,
			}),
			error: "user claiming it is not a player with an account",
		},
		{
			why: "placeholder is a fake player of test tournaments",
			args: async () => {
				await UserFactory.createFakePlayerPool();
				const fakePlayer = await db
					.selectFrom("User")
					.select("User.id")
					.where("User.isFakePlayer", "=", 1)
					.executeTakeFirstOrThrow();

				return { placeholderUserId: fakePlayer.id, userId: claimerId() };
			},
			error: "placeholder is a fake player of test tournaments",
		},
	])("rejects when $why", async ({ args, error }) => {
		expect(await AdminRepository.claimPlaceholder(await args())).toEqual({
			error,
		});
	});
});

describe("findAllBannedUsers", () => {
	let admin: { id: number };

	const createBannedUser = (
		bannedReason: string,
		bannedUntil: Temporal.Instant | null = null,
	) =>
		UserFactory.create(null, {
			ban: { bannedUntil, bannedReason, bannedByUserId: admin.id },
		});

	beforeEach(async () => {
		admin = await UserFactory.create();
	});

	test("returns empty Map when no users are banned", async () => {
		await UserFactory.create();

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.size).toBe(0);
	});

	test("returns Map with single banned user", async () => {
		const banned = await createBannedUser("Test ban");

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.size).toBe(1);
		expect(result.get(banned.id)).toBeDefined();
		expect(result.get(banned.id)?.userId).toBe(banned.id);
		expect(result.get(banned.id)).toMatchObject(PERMANENT);
		expect(result.get(banned.id)?.bannedReason).toBe("Test ban");
	});

	test("returns Map with multiple banned users", async () => {
		const first = await createBannedUser("Reason 1");
		const second = await createBannedUser("Reason 2");

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.size).toBe(2);
		expect(result.get(first.id)?.userId).toBe(first.id);
		expect(result.get(second.id)?.userId).toBe(second.id);
	});

	test("excludes non-banned users from results", async () => {
		const banned = await createBannedUser("Test ban");
		const [other, another] = await UserFactory.createMany(2);

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.size).toBe(1);
		expect(result.get(banned.id)).toBeDefined();
		expect(result.get(other.id)).toBeUndefined();
		expect(result.get(another.id)).toBeUndefined();
	});

	test("includes both permanently and temporarily banned users", async () => {
		const inAWeek = Temporal.Now.instant().add({ hours: 24 * 7 });

		const permanent = await createBannedUser("Permanent ban");
		const temporary = await createBannedUser("Temporary ban", inAWeek);

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.size).toBe(2);
		expect(result.get(permanent.id)).toMatchObject(PERMANENT);
		expect(result.get(temporary.id)).toMatchObject(until(inAWeek));
	});

	test("tells a ban staff gave from an automatic one", async () => {
		const byStaff = await createBannedUser("By staff");
		const automatic = await UserFactory.create(null, {
			ban: { bannedUntil: null, bannedReason: null, bannedByUserId: null },
		});

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.get(byStaff.id)?.isBannedByStaff).toBe(true);
		expect(result.get(automatic.id)?.isBannedByStaff).toBe(false);
	});

	test("an automatic ban after a staff ban was lifted isn't staff's", async () => {
		const user = await createBannedUser("By staff");
		await AdminRepository.unbanUser({
			userId: user.id,
			unbannedByUserId: admin.id,
		});
		await AdminRepository.banUser({
			userId: user.id,
			bannedUntil: null,
			bannedReason: null,
			bannedByUserId: null,
		});

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.get(user.id)?.isBannedByStaff).toBe(false);
	});
});

describe("banUser", () => {
	beforeEach(async () => {
		await createUsers(3);
	});

	test("permanently bans user", async () => {
		await AdminRepository.banUser({
			userId: users.id(1),
			bannedUntil: null,
			bannedReason: "Test permanent ban",
			bannedByUserId: users.id(2),
		});

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.get(users.id(1))).toMatchObject(PERMANENT);
		expect(result.get(users.id(1))?.bannedReason).toBe("Test permanent ban");
	});

	test("temporarily bans user", async () => {
		const inAWeek = Temporal.Now.instant().add({ hours: 24 * 7 });

		await AdminRepository.banUser({
			userId: users.id(1),
			bannedUntil: inAWeek,
			bannedReason: "Test temporary ban",
			bannedByUserId: users.id(2),
		});

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.get(users.id(1))).toMatchObject(until(inAWeek));
		expect(result.get(users.id(1))?.bannedReason).toBe("Test temporary ban");
	});

	test("sets bannedReason correctly", async () => {
		const reason = "Violating terms of service";

		await AdminRepository.banUser({
			userId: users.id(1),
			bannedUntil: null,
			bannedReason: reason,
			bannedByUserId: users.id(2),
		});

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.get(users.id(1))?.bannedReason).toBe(reason);
	});

	test("creates BanLog entry when bannedByUserId is provided", async () => {
		await AdminRepository.banUser({
			userId: users.id(1),
			bannedUntil: null,
			bannedReason: "Test ban",
			bannedByUserId: users.id(2),
		});

		const modInfo = await UserRepository.findModInfoById(users.id(1));

		expect(modInfo?.banLogs).toHaveLength(1);
		expect(modInfo?.banLogs[0]).toMatchObject(PERMANENT);
		expect(modInfo?.banLogs[0].bannedReason).toBe("Test ban");
		expect(modInfo?.banLogs[0].id).toBe(users.id(2));
	});

	test("does not create BanLog when bannedByUserId is null (automatic ban)", async () => {
		await AdminRepository.banUser({
			userId: users.id(1),
			bannedUntil: null,
			bannedReason: "Automatic ban",
			bannedByUserId: null,
		});

		const modInfo = await UserRepository.findModInfoById(users.id(1));

		expect(modInfo?.banLogs).toHaveLength(0);
	});

	test("updates existing user correctly", async () => {
		const bannedUsers = await AdminRepository.findAllBannedUsers();
		expect(bannedUsers.size).toBe(0);

		await AdminRepository.banUser({
			userId: users.id(1),
			bannedUntil: null,
			bannedReason: "First ban",
			bannedByUserId: users.id(2),
		});

		let result = await AdminRepository.findAllBannedUsers();
		expect(result.size).toBe(1);

		await AdminRepository.banUser({
			userId: users.id(1),
			bannedUntil: null,
			bannedReason: "Updated ban reason",
			bannedByUserId: users.id(2),
		});

		result = await AdminRepository.findAllBannedUsers();
		expect(result.size).toBe(1);
		expect(result.get(users.id(1))?.bannedReason).toBe("Updated ban reason");

		const modInfo = await UserRepository.findModInfoById(users.id(1));
		expect(modInfo?.banLogs).toHaveLength(2);
		expect(modInfo?.banLogs[0].bannedReason).toBe("Updated ban reason");
		expect(modInfo?.banLogs[1].bannedReason).toBe("First ban");
	});

	test("revokes the banned user's API tokens", async () => {
		await ApiTokenFactory.create({ userId: users.id(1), type: "read" });
		await ApiTokenFactory.create({ userId: users.id(1), type: "write" });
		await ApiTokenFactory.create({ userId: users.id(2), type: "read" });

		await AdminRepository.banUser({
			userId: users.id(1),
			bannedUntil: null,
			bannedReason: "Test ban",
			bannedByUserId: users.id(2),
		});

		expect(
			await ApiRepository.findTokenByUserId(users.id(1), "read"),
		).toBeUndefined();
		expect(
			await ApiRepository.findTokenByUserId(users.id(1), "write"),
		).toBeUndefined();
		expect(
			await ApiRepository.findTokenByUserId(users.id(2), "read"),
		).toBeDefined();
	});
});

describe("revokeHelpdeskAccess", () => {
	const bannedId = () => users.id(1);
	const staffId = () => users.id(2);

	const ban = (bannedUntil: Temporal.Instant | null = null) =>
		AdminRepository.banUser({
			userId: bannedId(),
			bannedUntil,
			bannedReason: null,
			bannedByUserId: staffId(),
		});
	const isRevoked = async () =>
		(await AdminRepository.findAllBannedUsers()).get(bannedId())
			?.isHelpdeskRevoked;

	beforeEach(async () => {
		await createUsers(2);
	});

	test("revokes the banned user's helpdesk access", async () => {
		await ban();

		await AdminRepository.revokeHelpdeskAccess(bannedId());

		expect(await isRevoked()).toBe(1);
	});

	test("changing an ongoing ban keeps it revoked", async () => {
		await ban();
		await AdminRepository.revokeHelpdeskAccess(bannedId());

		await ban(Temporal.Now.instant().add({ hours: 24 }));

		expect(await isRevoked()).toBe(1);
	});

	test("a new ban after the earlier one lifted gives the access back", async () => {
		await ban(Temporal.Now.instant().subtract({ hours: 24 }));
		await AdminRepository.revokeHelpdeskAccess(bannedId());

		await ban();

		expect(await isRevoked()).toBe(0);
	});

	test("a ban after an unban gives the access back", async () => {
		await ban();
		await AdminRepository.revokeHelpdeskAccess(bannedId());

		await AdminRepository.unbanUser({
			userId: bannedId(),
			unbannedByUserId: staffId(),
		});
		await ban();

		expect(await isRevoked()).toBe(0);
	});
});

describe("findBanByUserId", () => {
	const bannedId = () => users.id(1);
	const staffId = () => users.id(2);
	const FIRST_BAN_AT = Temporal.Instant.from("2026-01-01T12:00:00Z");
	const daysLater = (days: number) => FIRST_BAN_AT.add({ hours: 24 * days });

	const banAt = (
		at: Temporal.Instant,
		bannedUntil: Temporal.Instant | null = null,
	) => {
		vi.setSystemTime(at.epochMilliseconds);
		return AdminRepository.banUser({
			userId: bannedId(),
			bannedUntil,
			bannedReason: null,
			bannedByUserId: staffId(),
		});
	};
	const bannedAt = async () =>
		(await AdminRepository.findBanByUserId(bannedId()))?.bannedAt;

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		await createUsers(2);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("a new ban starts its bannedAt", async () => {
		await banAt(FIRST_BAN_AT);

		expect(await bannedAt()).toEqual(FIRST_BAN_AT);
	});

	test("changing an ongoing ban keeps its bannedAt", async () => {
		await banAt(FIRST_BAN_AT);

		await banAt(daysLater(1), daysLater(7));

		expect(await bannedAt()).toEqual(FIRST_BAN_AT);
	});

	test("a ban after the earlier one lifted starts a new bannedAt", async () => {
		await banAt(FIRST_BAN_AT, daysLater(1));
		const secondBanAt = daysLater(2);

		await banAt(secondBanAt);

		expect(await bannedAt()).toEqual(secondBanAt);
	});

	test("an unban clears bannedAt", async () => {
		await banAt(FIRST_BAN_AT);

		await AdminRepository.unbanUser({
			userId: bannedId(),
			unbannedByUserId: staffId(),
		});

		expect(await bannedAt()).toBeNull();
	});
});

describe("unbanUser", () => {
	let banner: { id: number };
	let unbanner: { id: number };

	const createBannedUser = (
		bannedReason: string,
		bannedUntil: Temporal.Instant | null = null,
	) =>
		UserFactory.create(null, {
			ban: { bannedUntil, bannedReason, bannedByUserId: banner.id },
		});

	beforeEach(async () => {
		// the unban log records who unbanned by their Discord id
		banner = await UserFactory.create({ discordId: "1" });
		unbanner = await UserFactory.create({ discordId: "2" });
	});

	test("unbans a previously banned user", async () => {
		const banned = await createBannedUser("Test ban");

		let result = await AdminRepository.findAllBannedUsers();
		expect(result.size).toBe(1);

		await AdminRepository.unbanUser({
			userId: banned.id,
			unbannedByUserId: unbanner.id,
		});

		result = await AdminRepository.findAllBannedUsers();
		expect(result.size).toBe(0);
	});

	test("creates BanLog entry with correct unbannedByUserId", async () => {
		const banned = await createBannedUser("Test ban");

		await AdminRepository.unbanUser({
			userId: banned.id,
			unbannedByUserId: unbanner.id,
		});

		const modInfo = await UserRepository.findModInfoById(banned.id);

		expect(modInfo?.banLogs).toHaveLength(2);

		const unbanLog = modInfo?.banLogs.find(BanStatus.isUnban);
		expect(unbanLog).toBeDefined();
		expect(unbanLog?.bannedReason).toBeNull();
		expect(unbanLog?.id).toBe(unbanner.id);
	});

	test("can unban permanently banned user", async () => {
		const banned = await createBannedUser("Permanent ban");

		await AdminRepository.unbanUser({
			userId: banned.id,
			unbannedByUserId: unbanner.id,
		});

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.size).toBe(0);
	});

	test("can unban temporarily banned user", async () => {
		const inAWeek = Temporal.Now.instant().add({ hours: 24 * 7 });

		const banned = await createBannedUser("Temporary ban", inAWeek);

		await AdminRepository.unbanUser({
			userId: banned.id,
			unbannedByUserId: unbanner.id,
		});

		const result = await AdminRepository.findAllBannedUsers();

		expect(result.size).toBe(0);
	});
});

describe("replacePlusTiers", () => {
	// tier * 2 + 1, so tier 1 is 3 and the tier 4 users default to is 9
	const TIER_1_SORT_VALUE = 3;
	const NO_TIER_SORT_VALUE = 9;
	const SPLATTERSHOT = 40;

	const createBuild = (ownerId: number) =>
		BuildFactory.create({
			ownerId,
			weaponSplIds: [SPLATTERSHOT],
			isPrivate: 0,
		});

	const sortValueByBuildId = async (buildId: number) => {
		const buildWeapon = await db
			.selectFrom("BuildWeapon")
			.select("sortValue")
			.where("buildId", "=", buildId)
			.executeTakeFirstOrThrow();

		return buildWeapon.sortValue;
	};

	beforeEach(async () => {
		await createUsers(4);
	});

	const SUGGESTED_TIER = 2;
	const suggestedId = () => users.id(1);
	const voterIds = () => users.ids().slice(1);

	const suggest = () =>
		PlusSuggestionFactory.create({
			authorId: voterIds()[0],
			suggestedId: suggestedId(),
			tier: SUGGESTED_TIER,
			votingMonth: lastCompletedVotingMonth(),
		});

	const voteOnSuggested = (score: number) =>
		PlusVoteFactory.createMany(voterIds().length, (index) => ({
			authorId: voterIds()[index],
			votedId: suggestedId(),
			tier: SUGGESTED_TIER,
			score,
		}));

	const everyoneInTier = (plusTier: number) =>
		users.ids().map((userId) => ({ userId, plusTier }));

	const suggestionCount = async () => {
		const rows = await db.selectFrom("PlusSuggestion").select("id").execute();

		return rows.length;
	};

	test("deletes the suggestion of a user given the tier before the voting, so failing it demotes them instead of removing them", async () => {
		await suggest();
		await AdminRepository.replacePlusTiers(everyoneInTier(SUGGESTED_TIER));
		await voteOnSuggested(PLUS_DOWNVOTE);

		expect(await suggestionCount()).toBe(0);
		expect(
			await PlusVotingRepository.findAllPlusTiersFromLatestVoting(),
		).toContainEqual({ userId: suggestedId(), plusTier: SUGGESTED_TIER + 1 });
	});

	test.each([
		{ why: "above the suggested tier", plusTier: 1, expectedCount: 0 },
		{ why: "in the suggested tier", plusTier: 2, expectedCount: 0 },
		{ why: "below the suggested tier", plusTier: 3, expectedCount: 1 },
		{ why: "without a tier", plusTier: null, expectedCount: 1 },
	])(
		"leaves $expectedCount suggestions of a user the new tiers put $why",
		async ({ plusTier, expectedCount }) => {
			await suggest();
			await AdminRepository.replacePlusTiers([
				...everyoneInTier(SUGGESTED_TIER).filter(
					({ userId }) => userId !== suggestedId(),
				),
				...(plusTier ? [{ userId: suggestedId(), plusTier }] : []),
			]);

			expect(await suggestionCount()).toBe(expectedCount);
		},
	);

	test("deletes the suggestion of a member when only an earlier voting has votes", async () => {
		await PlusVoteFactory.create({
			authorId: voterIds()[0],
			votedId: voterIds()[1],
			votingMonth: Temporal.PlainYearMonth.from("2020-01"),
		});
		await suggest();
		await AdminRepository.replacePlusTiers(everyoneInTier(SUGGESTED_TIER));

		expect(await suggestionCount()).toBe(0);
	});

	test("keeps the suggestion of a user who passed a voting already cast", async () => {
		await suggest();
		await voteOnSuggested(PLUS_UPVOTE);
		await AdminRepository.replacePlusTiers(everyoneInTier(SUGGESTED_TIER));

		expect(await suggestionCount()).toBe(1);
	});

	test("refreshes the sort values of the builds a new tier applies to", async () => {
		const build = await createBuild(users.id(1));

		expect(await sortValueByBuildId(build.id)).toBe(NO_TIER_SORT_VALUE);

		await AdminRepository.replacePlusTiers([
			{ userId: users.id(1), plusTier: 1 },
		]);

		expect(await sortValueByBuildId(build.id)).toBe(TIER_1_SORT_VALUE);
	});

	test("refreshes the sort values of the builds of a user left out of the new tiers", async () => {
		await AdminRepository.replacePlusTiers([
			{ userId: users.id(1), plusTier: 1 },
		]);
		const build = await createBuild(users.id(1));

		expect(await sortValueByBuildId(build.id)).toBe(TIER_1_SORT_VALUE);

		await AdminRepository.replacePlusTiers([
			{ userId: users.id(2), plusTier: 1 },
		]);

		expect(await sortValueByBuildId(build.id)).toBe(NO_TIER_SORT_VALUE);
	});
});

describe("linkUserAndPlayer", () => {
	const SPLATTERSHOT = 40;
	const previousUserId = () => users.id(1);
	const newUserId = () => users.id(2);

	beforeEach(async () => {
		await createUsers(2);
		await BadgeFactory.createMany(SPLATOON_3_XP_BADGE_VALUES.length, (i) => ({
			code: String(SPLATOON_3_XP_BADGE_VALUES[i]),
		}));
	});

	test("removes the top 500 mark from the builds of the user the player was linked to before", async () => {
		await XRankPlacementFactory.create({
			playerUserId: previousUserId(),
			weaponSplId: SPLATTERSHOT,
			rank: 1,
		});
		await BuildFactory.create({
			ownerId: previousUserId(),
			weaponSplIds: [SPLATTERSHOT],
		});
		const [placement] = await XRankPlacementRepository.findPlacementsByUserId(
			previousUserId(),
		);

		await AdminRepository.linkUserAndPlayer({
			userId: newUserId(),
			playerId: placement.playerId,
		});

		const [build] = await BuildRepository.findAllByUserId(previousUserId());
		expect(build.weapons[0].isTop500).toBe(0);
	});
});
