import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DEV_TEST_ID, STAFF_TEST_ID } from "~/db/seed/constants";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as ChatCustomImageFactory from "~/db/seed/factories/ChatCustomImageFactory";
import * as PlusVoteFactory from "~/db/seed/factories/PlusVoteFactory";
import * as SkillFactory from "~/db/seed/factories/SkillFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as Bans from "~/features/ban/core/Bans.server";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import { deleteFromS3 } from "~/features/img-upload/s3.server";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import { userSkills } from "~/features/mmr/tiered.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import {
	assertResponseErrored,
	callMutationAnswer,
	type TestUser,
} from "~/utils/Test";
import * as AdminRepository from "../AdminRepository.server";
import { ADMIN_ID } from "../admin-constants";
import * as mutations from "./admin-mutations";

vi.mock("~/features/img-upload/s3.server", () => ({
	deleteFromS3: vi.fn(),
}));

const users = UserFactory.pool();

// account migration is asserted through Discord ids
const createUsers = (count = 2) =>
	users.create(count, (index) => ({ discordId: String(index) }));

const countPlusTierMembers = (tier = 1) =>
	db
		.selectFrom("PlusTier")
		.where("PlusTier.tier", "=", tier)
		.select(({ fn }) => fn.count<number>("PlusTier.tier").as("count"))
		.executeTakeFirstOrThrow()
		.then((row) => row.count);

const createLeaderboard = (userIds: number[]) =>
	SkillFactory.createMany(
		userIds.length,
		(index) => ({ userId: userIds[index], mu: userIds.length - index }),
		{ matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD },
	);

const skipPlusForSeason = (userId: number, seasonNth: number) =>
	// the app only ever reads the column; the one thing that sets it is
	// `scripts/skip-plus.ts`, itself a raw update with no repository function behind it
	// biome-ignore lint/plugin: no production write reaches the column
	db
		.updateTable("User")
		.set({ plusSkippedForSeasonNth: seasonNth })
		.where("User.id", "=", userId)
		.execute();

const refreshPlusTiers = () =>
	callMutationAnswer(() => mutations.refreshPlusTiers({}), { user: "admin" });

describe("refreshPlusTiers", () => {
	beforeEach(async () => {
		vi.useFakeTimers();
		await Bans.refresh();
	});

	afterEach(async () => {
		vi.useRealTimers();
	});

	test("gives correct amount of plus tiers", async () => {
		vi.setSystemTime(new Date("2023-12-12T00:00:00.000Z"));

		await createUsers(10);
		await PlusVoteFactory.createMany(10, (index) => ({
			authorId: users.id(1),
			votedId: users.id(index + 1),
			score: index < 5 ? -1 : 1,
		}));

		await refreshPlusTiers();

		expect(await countPlusTierMembers()).toBe(5);
	});

	test("60% or more guarantees pass", async () => {
		vi.setSystemTime(new Date("2023-12-12T00:00:00.000Z"));

		await createUsers(10);

		// 60% - auto-pass
		await PlusVoteFactory.createMany(10, (index) => ({
			authorId: users.id(index + 1),
			votedId: users.id(1),
			score: index < 4 ? -1 : 1,
		}));

		await refreshPlusTiers();

		expect(await countPlusTierMembers()).toBe(1);
	});

	test("40% or less does not pass", async () => {
		vi.setSystemTime(new Date("2023-12-12T00:00:00.000Z"));

		await createUsers(10);

		// 40% - auto-fail
		await PlusVoteFactory.createMany(10, (index) => ({
			authorId: users.id(index + 1),
			votedId: users.id(1),
			score: index < 6 ? -1 : 1,
		}));

		await refreshPlusTiers();

		expect(await countPlusTierMembers()).toBe(0);
	});

	test("middle zone (40-60%) passes when quota has room", async () => {
		vi.setSystemTime(new Date("2023-12-12T00:00:00.000Z"));

		await createUsers(10);

		// 50% - middle zone, should pass (quota=50 for tier 1)
		await PlusVoteFactory.createMany(10, (index) => ({
			authorId: users.id(index + 1),
			votedId: users.id(1),
			score: index < 5 ? -1 : 1,
		}));

		await refreshPlusTiers();

		expect(await countPlusTierMembers()).toBe(1);
	});

	test("combines leaderboard and voting results (after season over)", async () => {
		vi.setSystemTime(new Date("2023-11-29T00:00:00.000Z"));

		await createUsers();
		await PlusVoteFactory.create({
			authorId: users.id(1),
			votedId: users.id(1),
			score: 1,
		});
		await createLeaderboard([users.id(2)]);

		await refreshPlusTiers();

		expect(await countPlusTierMembers()).toBe(2);
	});

	test("skips users from leaderboard with the skip flag for the season", async () => {
		vi.setSystemTime(new Date("2023-11-29T00:00:00.000Z"));

		await createUsers(11);
		await createLeaderboard(users.ids());

		await skipPlusForSeason(users.id(1), 1);

		await refreshPlusTiers();

		expect(await countPlusTierMembers(1)).toBe(5);
		expect(await countPlusTierMembers(2)).toBe(5);
	});

	test("passes a banned leaderboard user's plus server spot to the next in line", async () => {
		vi.setSystemTime(new Date("2023-11-29T00:00:00.000Z"));

		await createUsers(7);
		await createLeaderboard(users.ids().slice(1));
		await UserFactory.grant(users.id(2), {
			ban: { bannedUntil: null, bannedReason: null, bannedByUserId: null },
		});
		await Bans.refresh();

		await refreshPlusTiers();

		expect(await countPlusTierMembers(1)).toBe(5);
	});

	test("plus server skip flag ignored if for past season", async () => {
		vi.setSystemTime(new Date("2023-11-29T00:00:00.000Z"));

		await createUsers(11);
		await createLeaderboard(users.ids());

		await skipPlusForSeason(users.id(1), 0);

		await refreshPlusTiers();

		expect(await countPlusTierMembers(1)).toBe(5);
		expect(await countPlusTierMembers(2)).toBe(6);
	});

	test("ignores leaderboard while season is ongoing", async () => {
		vi.setSystemTime(new Date("2024-02-15T00:00:00.000Z"));

		await createUsers();
		await PlusVoteFactory.create({
			authorId: users.id(1),
			votedId: users.id(1),
			score: 1,
		});
		await createLeaderboard([users.id(2)]);

		await refreshPlusTiers();

		expect(await countPlusTierMembers()).toBe(1);
		expect(await countPlusTierMembers(2)).toBe(0);
	});

	test("leaderboard gives members to all tiers", async () => {
		vi.setSystemTime(new Date("2023-11-20T00:00:00.000Z"));

		await createUsers(60);
		await createLeaderboard(users.ids());

		await refreshPlusTiers();

		expect(await countPlusTierMembers()).toBeGreaterThan(0);
		expect(await countPlusTierMembers(2)).toBeGreaterThan(0);
		expect(await countPlusTierMembers(3)).toBeGreaterThan(0);
	});

	test("gives membership if failed voting and is on the leaderboard", async () => {
		vi.setSystemTime(new Date("2023-11-29T00:00:00.000Z"));

		await createUsers(1);
		await PlusVoteFactory.create({
			authorId: users.id(1),
			votedId: users.id(1),
			score: -1,
		});
		await createLeaderboard([users.id(1)]);

		await refreshPlusTiers();

		expect(await countPlusTierMembers(1)).toBe(1);
	});

	test("gives membership if failed voting and is on the leaderboard and season ended last month", async () => {
		vi.setSystemTime(new Date("2023-12-29T00:00:00.000Z"));

		await createUsers(1);
		await PlusVoteFactory.create({
			authorId: users.id(1),
			votedId: users.id(1),
			score: -1,
		});
		await createLeaderboard([users.id(1)]);

		await refreshPlusTiers();

		expect(await countPlusTierMembers(1)).toBe(1);
	});

	test("members who fails voting drops one tier", async () => {
		vi.setSystemTime(new Date("2024-02-15T00:00:00.000Z"));

		await createUsers(1);
		await PlusVoteFactory.create({
			authorId: users.id(1),
			votedId: users.id(1),
			score: 1,
			votingMonth: Temporal.PlainYearMonth.from("2023-12"),
		});

		await PlusVoteFactory.create({
			authorId: users.id(1),
			votedId: users.id(1),
			score: -1,
			votingMonth: Temporal.PlainYearMonth.from("2024-03"),
		});

		await refreshPlusTiers();

		expect(await countPlusTierMembers(2)).toBe(1);
	});
});

const migrateUser = () =>
	callMutationAnswer(
		() => mutations.migrateUser({ oldUser: users.id(1), newUser: users.id(2) }),
		{ user: "admin" },
	);

describe("migrateUser", () => {
	beforeEach(async () => {
		await createUsers(2);
	});

	test("migrates a blank account", async () => {
		expect(await UserRepository.findIdByIdentifier("0")).toBeDefined();
		expect(await UserRepository.findIdByIdentifier("1")).toBeDefined();

		await migrateUser();

		const oldUser = await UserRepository.findIdByIdentifier("0"); // these are discord ids
		const newUser = await UserRepository.findIdByIdentifier("1");

		expect(oldUser).toBeUndefined();
		expect(newUser?.id).toBe(users.id(1)); // took the old user's id
	});

	test("refuses migrating an account to itself", async () => {
		const response = await callMutationAnswer(
			() =>
				mutations.migrateUser({ oldUser: users.id(1), newUser: users.id(1) }),
			{ user: "admin" },
		);

		assertResponseErrored(response, "Old and new user are the same");
		expect(await UserRepository.findIdByIdentifier("0")).toBeDefined();
	});

	describe("of a privileged account", () => {
		const migrateAsStaff = (args: { oldUser: number; newUser: number }) =>
			callMutationAnswer(() => mutations.migrateUser(args), {
				user: STAFF_TEST_ID,
			});

		beforeEach(async () => {
			await UserFactory.createStaff();
			await UserFactory.createDev();
		});

		test.each([
			{ why: "the admin", privilegedId: ADMIN_ID },
			{ why: "staff", privilegedId: STAFF_TEST_ID },
			{ why: "a developer", privilegedId: DEV_TEST_ID },
		])(
			"rejects staff migrating $why as the old or the new user",
			async ({ privilegedId }) => {
				const otherId = users.id(2);

				expect(
					await migrateAsStaff({ oldUser: privilegedId, newUser: otherId }),
				).toMatchObject({ status: 403 });
				expect(
					await migrateAsStaff({ oldUser: otherId, newUser: privilegedId }),
				).toMatchObject({ status: 403 });

				expect(await UserRepository.findLeanById(privilegedId)).toBeDefined();
				expect(await UserRepository.findLeanById(otherId)).toBeDefined();
			},
		);

		test("the admin migrates a staff account", async () => {
			const answer = await callMutationAnswer(
				() =>
					mutations.migrateUser({
						oldUser: STAFF_TEST_ID,
						newUser: users.id(2),
					}),
				{ user: "admin" },
			);

			expect(answer).toMatchObject({ toast: { variant: "success" } });
			expect(await UserRepository.findLeanById(users.id(2))).toBeUndefined();
			expect(await UserRepository.findLeanById(STAFF_TEST_ID)).toBeDefined();
		});
	});

	test("two accounts with teams results in an error", async () => {
		await TeamFactory.create({ memberUserIds: [users.id(1)] });
		await TeamFactory.create({ memberUserIds: [users.id(2)] });

		const response = await migrateUser();

		assertResponseErrored(response, "both old and new user are in teams");
	});

	const membershipOf = (userId: number) =>
		db
			.selectFrom("AllTeamMember")
			.select(["userId"])
			.where("userId", "=", userId)
			.executeTakeFirst();

	test("deletes past team membership status of the new user", async () => {
		const team = await TeamFactory.create({ memberUserIds: [users.id(2)] });
		await TeamRepository.deleteById(team.id);

		const membershipBeforeMigration = await membershipOf(users.id(2));
		expect(membershipBeforeMigration).toBeDefined();

		await migrateUser();

		const membershipAfterMigration = await membershipOf(users.id(2));

		expect(membershipAfterMigration).toBeUndefined();
	});

	test("handles old user member of the same team as new user (old user has left the team, new user current)", async () => {
		const team = await TeamFactory.create({
			memberUserIds: [users.id(2), users.id(1)],
		});
		await TeamRepository.handleMemberLeaving({
			teamId: team.id,
			userId: users.id(1),
		});

		for (const id of [users.id(1), users.id(2)]) {
			const membership = await membershipOf(id);
			expect(membership).toBeDefined();
		}

		await migrateUser();

		const membershipOldUser = await membershipOf(users.id(1));
		const membershipNewUser = await membershipOf(users.id(2));

		expect(membershipOldUser).toBeDefined();
		expect(membershipNewUser).toBeUndefined();
	});

	test("keeps the match profile weapon pool of the old user when migrating", async () => {
		await UserFactory.grant(users.id(1), {
			matchProfile: { weaponPool: [{ id: 1, isFavorite: true }] },
		});
		await UserFactory.grant(users.id(2), {
			matchProfile: { weaponPool: [{ id: 10, isFavorite: false }] },
		});

		await migrateUser();

		const migratedUser = await MatchProfileRepository.findSettingsByUserId(
			users.id(1),
		);

		expect(await UserRepository.findIdByIdentifier("0")).toBeUndefined();
		expect(migratedUser.weaponPool).toEqual([
			{ weaponSplId: 1, isFavorite: 1, isTenStar: 0 },
		]);
	});

	test("deletes builds from the new user when migrating", async () => {
		await BuildFactory.create({ ownerId: users.id(2) });

		const buildsBefore = await BuildRepository.findAllByUserId(users.id(2));

		expect(buildsBefore.length).toBe(1);

		await migrateUser();

		const oldUser = await UserRepository.findIdByIdentifier("0");
		expect(oldUser).toBeUndefined();

		for (const id of [users.id(1), users.id(2)]) {
			const buildsAfter = await BuildRepository.findAllByUserId(id);
			expect(buildsAfter.length).toBe(0);
		}
	});
});

describe("claimPlaceholder", () => {
	const CLAIMED_SEASON = 1;

	beforeEach(async () => {
		await createUsers(2);
	});

	const claim = (placeholderUserId: number) =>
		callMutationAnswer(
			() =>
				mutations.claimPlaceholder({ placeholderUserId, user: users.id(1) }),
			{ user: "admin" },
		);

	test("deletes the claimed placeholder", async () => {
		const placeholder = await UserFactory.createPlaceholder();

		await claim(placeholder.id);

		expect(await UserRepository.findPlaceholderById(placeholder.id)).toBe(
			undefined,
		);
	});

	test("refreshes the tiers of the seasons the placeholder had skill in", async () => {
		const placeholder = await UserFactory.createPlaceholder();
		await SkillFactory.create(
			{ userId: placeholder.id, season: CLAIMED_SEASON },
			{ matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD },
		);
		// cached before the claim, like a season whose tiers are already computed
		await userSkills(CLAIMED_SEASON);

		await claim(placeholder.id);

		expect(
			(await userSkills(CLAIMED_SEASON)).userSkills[users.id(1)],
		).toBeDefined();
	});

	test("shows why a claim failed", async () => {
		const response = await claim(users.id(2));

		assertResponseErrored(
			response,
			"placeholder is not a player without an account",
		);
	});
});

describe("turnOffNoScreen", () => {
	beforeEach(async () => {
		await createUsers(2);
	});

	const turnOff = (userId: number) =>
		callMutationAnswer(() => mutations.turnOffNoScreen({ user: userId }), {
			user: "admin",
		});

	test("turns off the setting the user can't turn off themselves", async () => {
		await UserFactory.grant(users.id(2), { noScreen: "ENABLED" });

		await turnOff(users.id(2));

		expect(await MatchProfileRepository.hasNoScreenByUserId(users.id(2))).toBe(
			false,
		);
	});

	test("says when the user does not have it on", async () => {
		const response = await turnOff(users.id(2));

		assertResponseErrored(
			response,
			"The user is not avoiding Splattercolor Screen",
		);
	});
});

const targetId = () => users.id(1);

const modLog = () =>
	db
		.selectFrom("ModActionLog")
		.select([
			"ModActionLog.type",
			"ModActionLog.actorUserId",
			"ModActionLog.targetUserId",
			"ModActionLog.metadata",
		])
		.execute();

describe("staff actions about a user", () => {
	const ban = (actor: TestUser | undefined, userId = targetId()) =>
		callMutationAnswer(
			() =>
				mutations.banUser({
					user: userId,
					reason: "Griefing",
					expiresAt: null,
				}),
			{ user: actor },
		);

	const giveTournamentOrganizer = (actor: TestUser | undefined) =>
		callMutationAnswer(
			() => mutations.giveTournamentOrganizer({ user: targetId() }),
			{ user: actor },
		);

	const isBanned = async (userId: number) =>
		(await AdminRepository.findAllBannedUsers()).has(userId);

	const isTargetBanned = () => isBanned(targetId());

	const isTargetTournamentOrganizer = async () =>
		Boolean(
			(await UserRepository.findModInfoById(targetId()))?.isTournamentOrganizer,
		);

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await UserFactory.createRegular();
		await users.create(1);
		await UserFactory.createStaff();
	});

	test("staff ban a user", async () => {
		const answer = await ban(STAFF_TEST_ID);

		expect(answer).toMatchObject({ toast: { variant: "success" } });
		expect(await isTargetBanned()).toBe(true);
	});

	test("logs the ban in the mod log", async () => {
		await ban(STAFF_TEST_ID);

		expect(await modLog()).toEqual([
			{
				type: "BAN_USER",
				actorUserId: STAFF_TEST_ID,
				targetUserId: targetId(),
				metadata: { reason: "Griefing", expiresAt: null },
			},
		]);
	});

	test("logs the role given in the mod log", async () => {
		await giveTournamentOrganizer("admin");

		expect(await modLog()).toEqual([
			{
				type: "GIVE_ROLE",
				actorUserId: ADMIN_ID,
				targetUserId: targetId(),
				metadata: { role: "TOURNAMENT_ORGANIZER" },
			},
		]);
	});

	test.each([
		{ why: "a regular user", actor: "regular" as const, status: 403 },
		{ why: "a logged-out visitor", actor: undefined, status: 401 },
	])("rejects $why banning a user", async ({ actor, status }) => {
		expect(await ban(actor)).toMatchObject({ status });

		expect(await isTargetBanned()).toBe(false);
		expect(await modLog()).toEqual([]);
	});

	test.each([
		{ why: "the admin", userId: ADMIN_ID },
		{ why: "staff", userId: STAFF_TEST_ID },
		{ why: "a developer", userId: DEV_TEST_ID },
	])("rejects staff banning $why", async ({ userId }) => {
		await UserFactory.createDev();

		expect(await ban(STAFF_TEST_ID, userId)).toMatchObject({ status: 403 });

		expect(await isBanned(userId)).toBe(false);
		expect(await modLog()).toEqual([]);
	});

	test("the admin bans a staff member", async () => {
		const answer = await ban("admin", STAFF_TEST_ID);

		expect(answer).toMatchObject({ toast: { variant: "success" } });
		expect(await isBanned(STAFF_TEST_ID)).toBe(true);
	});

	test("the admin can't be banned, not even by themselves", async () => {
		assertResponseErrored(
			await ban("admin", ADMIN_ID),
			"The admin can't be banned",
		);

		expect(await isBanned(ADMIN_ID)).toBe(false);
	});

	test("the admin gives a user tournament organizer permissions", async () => {
		const answer = await giveTournamentOrganizer("admin");

		expect(answer).toMatchObject({ toast: { variant: "success" } });
		expect(await isTargetTournamentOrganizer()).toBe(true);
	});

	test.each([
		{ why: "staff", actor: STAFF_TEST_ID },
		{ why: "a regular user", actor: "regular" as const },
	])(
		"rejects $why giving tournament organizer permissions, an admin only action",
		async ({ actor }) => {
			expect(await giveTournamentOrganizer(actor)).toMatchObject({
				status: 403,
			});

			expect(await isTargetTournamentOrganizer()).toBe(false);
		},
	);
});

describe("removeChatCustomImage", () => {
	const removeSticker = (customImageId: number, actor: TestUser) =>
		callMutationAnswer(() => mutations.removeChatCustomImage(customImageId), {
			user: actor,
		});

	beforeEach(async () => {
		vi.mocked(deleteFromS3).mockClear();

		await UserFactory.createRegular();
		await users.create(1);
		await UserFactory.createStaff();
	});

	test.each(["STICKER", "EMOTE"] as const)(
		"staff remove a custom %s, its file deleted from the bucket",
		async (kind) => {
			const sticker = await ChatCustomImageFactory.create({
				userId: targetId(),
				kind,
			});

			const answer = await removeSticker(sticker.id, STAFF_TEST_ID);

			expect(answer).toMatchObject({ toast: { variant: "success" } });
			const removed = await ChatCustomImageRepository.findByIdWithOwner(
				sticker.id,
			);
			expect(removed?.moderatorRemovedAt).toEqual(expect.any(Temporal.Instant));
			expect(deleteFromS3).toHaveBeenCalledWith([removed?.fileName]);
		},
	);

	test("rejects a regular user removing a sticker", async () => {
		const sticker = await ChatCustomImageFactory.create({ userId: targetId() });

		expect(await removeSticker(sticker.id, "regular")).toMatchObject({
			status: 403,
		});

		const kept = await ChatCustomImageRepository.findByIdWithOwner(sticker.id);
		expect(kept?.moderatorRemovedAt).toBeNull();
		expect(deleteFromS3).not.toHaveBeenCalled();
	});

	test("404s a sticker already removed", async () => {
		const sticker = await ChatCustomImageFactory.create(
			{ userId: targetId() },
			{ isRemovedByModerator: true },
		);

		expect(await removeSticker(sticker.id, STAFF_TEST_ID)).toMatchObject({
			status: 404,
		});
	});
});
