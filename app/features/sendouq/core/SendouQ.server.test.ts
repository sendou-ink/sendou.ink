import { beforeEach, describe, expect, test, vi } from "vitest";
import { backdate } from "~/db/seed/core/backdate";
import * as GroupMatchContinueVoteFactory from "~/db/seed/factories/GroupMatchContinueVoteFactory";
import * as SkillFactory from "~/db/seed/factories/SkillFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as SQReadyCheckFactory from "~/db/seed/factories/SQReadyCheckFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { UserMapModePreferences } from "~/db/tables-json";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import {
	freshUserSkills,
	refreshUserSkills,
} from "~/features/mmr/tiered.server";
import * as SQMatchRepository from "~/features/sendouq-match/SQMatchRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { timeAgo } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	SENDOUQ_LOOKING_PAGE,
	SENDOUQ_PAGE,
	SENDOUQ_PREPARING_PAGE,
	SENDOUQ_READY_PAGE,
	sendouQMatchPage,
} from "~/utils/urls";
import * as SQGroupRepository from "../SQGroupRepository.server";
import {
	refreshSendouQInstance,
	SendouQ,
	sqRedirectIfNeeded,
} from "./SendouQ.server";

const { mockSeasonCurrentOrPrevious, mockSeasonCurrent } = vi.hoisted(() => {
	const season = {
		nth: 1,
		starts: Temporal.Instant.from("2023-01-01T00:00:00Z"),
		ends: Temporal.Instant.from("2030-12-31T00:00:00Z"),
	};

	return {
		mockSeasonCurrentOrPrevious: vi.fn(() => season),
		mockSeasonCurrent: vi.fn((): typeof season | null => season),
	};
});

vi.mock("~/features/mmr/core/Seasons", () => ({
	currentOrPrevious: mockSeasonCurrentOrPrevious,
	current: mockSeasonCurrent,
}));

vi.mock("~/features/chat/ChatSystemMessage.server", () => ({
	notifyStatusChanged: vi.fn(),
	send: vi.fn(),
}));

/** Users are interchangeable here, so tests name them by 1-based position. */
const users = UserFactory.pool();

const userIds = (positions: number[]) =>
	positions.map((position) => users.id(position));

const createGroup = async (
	memberPositions: number[],
	options: {
		status?: "PREPARING" | "ACTIVE";
	} = {},
) => {
	const group = await SQGroupFactory.create({
		status: options.status ?? "ACTIVE",
		memberUserIds: userIds(memberPositions),
	});

	return group.id;
};

/** Gives every group the same `latestActionAt` so the recency tie-breaker stays neutral even when inserts straddle a second boundary (slow CI). */
const alignLatestActionAt = async (groupIds: number[]) => {
	const at = Temporal.Now.instant();

	for (const groupId of groupIds) {
		await backdate("Group", groupId, { latestActionAt: at });
	}
};

const inviteCodeOf = (position: number) =>
	SendouQ.findOwnGroup(users.id(position))!.inviteCode;

const preferring = (mode: ModeShort): UserMapModePreferences => ({
	modes: [{ mode, preference: "PREFER" }],
	pool: [],
});

/** Gives the user a match profile that prefers one mode and is neutral on the rest. */
const prefer = (position: number, mode: ModeShort) =>
	UserFactory.grant(users.id(position), {
		matchProfile: { mapModePreferences: preferring(mode) },
	});

/** Gives the user a match profile with a pool of stages for one mode. */
const pooling = (
	position: number,
	mode: ModeShort,
	stages: StageId[],
	preference: "PREFER" | "AVOID" = "PREFER",
) =>
	UserFactory.grant(users.id(position), {
		matchProfile: {
			mapModePreferences: {
				modes: [{ mode, preference }],
				pool: [{ mode, stages }],
			},
		},
	});

/** Puts the users in a team whose own preferences prefer one mode. */
const createTeam = (memberPositions: number[], mode: ModeShort) =>
	TeamFactory.create(
		{ memberUserIds: userIds(memberPositions) },
		{ mapModePreferences: preferring(mode) },
	);

/** Ranks a user: a higher `mu` is a higher ordinal, and with it a higher tier. */
const createSkill = (position: number, mu: number) =>
	SkillFactory.create(
		{ userId: users.id(position), mu },
		{ matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD },
	);

describe("SendouQ", () => {
	describe("likesReceivedCount", () => {
		beforeEach(async () => {
			await users.create(8);
		});

		test("returns 0 for a group nobody has liked", async () => {
			const groupId = await createGroup([1]);
			await refreshSendouQInstance();

			expect(SendouQ.likesReceivedCount(groupId)).toBe(0);
		});

		test("counts likes received, not given", async () => {
			const likerGroup = await SQGroupFactory.create({
				memberUserIds: userIds([5]),
			});
			const secondLikerGroup = await SQGroupFactory.create({
				memberUserIds: userIds([6]),
			});
			const target = await SQGroupFactory.create(
				{ memberUserIds: userIds([1, 2]) },
				{ likedByGroupIds: [likerGroup.id, secondLikerGroup.id] },
			);
			await refreshSendouQInstance();

			expect(SendouQ.likesReceivedCount(target.id)).toBe(2);
			expect(SendouQ.likesReceivedCount(likerGroup.id)).toBe(0);
		});

		test("returns 0 for a group that has left the queue", async () => {
			const { alphaGroup } = await playOutMatchBetween(
				[1, 2, 3, 4],
				[5, 6, 7, 8],
			);
			await refreshSendouQInstance();

			expect(SendouQ.likesReceivedCount(alphaGroup.id)).toBe(0);
		});
	});

	describe("refreshSendouQInstance", () => {
		const notifyStatusChanged = () =>
			vi.mocked(ChatSystemMessage.notifyStatusChanged);

		beforeEach(async () => {
			await users.create(8);
			await refreshSendouQInstance();
			notifyStatusChanged().mockClear();
		});

		test("notifies the members of a group that received a like", async () => {
			const likerGroup = await SQGroupFactory.create({
				memberUserIds: userIds([5]),
			});
			await SQGroupFactory.create(
				{ memberUserIds: userIds([1, 2]) },
				{ likedByGroupIds: [likerGroup.id] },
			);
			await refreshSendouQInstance();

			expect(notifyStatusChanged()).toHaveBeenLastCalledWith(userIds([1, 2]));
		});

		test("notifies the members of a group whose liker went stale", async () => {
			const likerGroup = await SQGroupFactory.create({
				memberUserIds: userIds([5]),
			});
			await SQGroupFactory.create(
				{ memberUserIds: userIds([1, 2]) },
				{ likedByGroupIds: [likerGroup.id] },
			);
			await refreshSendouQInstance();
			notifyStatusChanged().mockClear();

			await backdate("Group", likerGroup.id, {
				latestActionAt: timeAgo({ minutes: 45 }),
			});
			await refreshSendouQInstance();

			expect(notifyStatusChanged()).toHaveBeenLastCalledWith(userIds([1, 2]));
		});

		test("notifies nobody when no group's received likes changed", async () => {
			const likerGroup = await SQGroupFactory.create({
				memberUserIds: userIds([5]),
			});
			await SQGroupFactory.create(
				{ memberUserIds: userIds([1, 2]) },
				{ likedByGroupIds: [likerGroup.id] },
			);
			await refreshSendouQInstance();
			notifyStatusChanged().mockClear();

			await refreshSendouQInstance();

			expect(notifyStatusChanged()).toHaveBeenLastCalledWith([]);
		});
	});

	describe("findOwnGroup", () => {
		beforeEach(async () => {
			await users.create(8);
		});

		test("returns group when user is a member", async () => {
			await createGroup([1, 2, 3]);
			await refreshSendouQInstance();

			const group = SendouQ.findOwnGroup(users.id(1));

			expect(group).toBeDefined();
			expect(group?.members.some((m) => m.id === users.id(1))).toBe(true);
		});

		test("returns undefined when user not in any group", async () => {
			await createGroup([1, 2, 3]);
			await refreshSendouQInstance();

			const group = SendouQ.findOwnGroup(users.id(4));

			expect(group).toBeUndefined();
		});

		test("returns correct group when multiple groups exist", async () => {
			await createGroup([1, 2]);
			await createGroup([3, 4]);
			await createGroup([5, 6]);
			await refreshSendouQInstance();

			const group = SendouQ.findOwnGroup(users.id(5));

			expect(group).toBeDefined();
			expect(group?.members.some((m) => m.id === users.id(5))).toBe(true);
			expect(group?.members.some((m) => m.id === users.id(1))).toBe(false);
		});

		test("solo group has the same tier as the user's personal tier", async () => {
			await createSkill(1, 100);
			await createSkill(2, 90);
			await createSkill(3, 80);
			await createSkill(4, 70);
			await refreshUserSkills(1);

			await createGroup([1]);
			await refreshSendouQInstance();

			const ownGroup = SendouQ.findOwnGroup(users.id(1))!;
			const { userSkills: skills } = await freshUserSkills(1);

			expect(ownGroup.tier).toMatchObject(skills[String(users.id(1))].tier);
		});
	});

	describe("findGroupByInviteCode", () => {
		beforeEach(async () => {
			await users.create(4);
		});

		test("returns group when invite code is valid", async () => {
			await createGroup([1]);
			await refreshSendouQInstance();

			const group = SendouQ.findGroupByInviteCode(inviteCodeOf(1));

			expect(group).toBeDefined();
			expect(group?.inviteCode).toBe(inviteCodeOf(1));
		});

		test("returns undefined when invite code is invalid", async () => {
			await createGroup([1]);
			await refreshSendouQInstance();

			const group = SendouQ.findGroupByInviteCode("INVALID");

			expect(group).toBeUndefined();
		});

		test("returns correct group when multiple groups exist", async () => {
			await createGroup([1]);
			await createGroup([2]);
			await createGroup([3]);
			await refreshSendouQInstance();

			const group = SendouQ.findGroupByInviteCode(inviteCodeOf(2));

			expect(group).toBeDefined();
			expect(group?.members[0].id).toBe(users.id(2));
		});
	});

	describe("modePreferences", () => {
		beforeEach(async () => {
			await users.create(4);
		});

		test("counts each member's own preferences when the group is not a team's", async () => {
			await prefer(1, "TC");

			await createGroup([1, 2, 3, 4]);
			await refreshSendouQInstance();

			expect(SendouQ.findOwnGroup(users.id(1))!.modePreferences).toEqual([
				"TC",
			]);
		});

		test("counts the team's own preferences when the group is a team's", async () => {
			for (const position of [1, 2, 3, 4]) {
				await prefer(position, "TC");
			}
			await createTeam([1, 2, 3, 4], "RM");

			await createGroup([1, 2, 3, 4]);
			await refreshSendouQInstance();

			expect(SendouQ.findOwnGroup(users.id(1))!.modePreferences).toEqual([
				"RM",
			]);
		});

		test.each([
			{
				why: "lists Splat Zones when nobody states a preference",
				stated: [],
				expected: ["SZ"],
			},
			{
				why: "leaves out a mode one member prefers and another avoids",
				stated: [
					{ position: 1, mode: "TC", preference: "PREFER" },
					{ position: 2, mode: "TC", preference: "AVOID" },
				],
				expected: ["SZ"],
			},
			{
				why: "lists a mode two members prefer even when a third avoids it",
				stated: [
					{ position: 1, mode: "TC", preference: "PREFER" },
					{ position: 2, mode: "TC", preference: "PREFER" },
					{ position: 3, mode: "TC", preference: "AVOID" },
				],
				expected: ["TC"],
			},
			{
				why: "does not count avoiding one mode against another",
				stated: [
					{ position: 1, mode: "TC", preference: "PREFER" },
					{ position: 2, mode: "RM", preference: "AVOID" },
				],
				expected: ["TC"],
			},
			{
				why: "lists every mode some member prefers",
				stated: [
					{ position: 1, mode: "TC", preference: "PREFER" },
					{ position: 2, mode: "RM", preference: "PREFER" },
				],
				expected: ["TC", "RM"],
			},
		] satisfies Array<{
			why: string;
			stated: Array<{
				position: number;
				mode: ModeShort;
				preference: "PREFER" | "AVOID";
			}>;
			expected: ModeShort[];
		}>)("$why", async ({ stated, expected }) => {
			for (const { position, mode, preference } of stated) {
				await UserFactory.grant(users.id(position), {
					matchProfile: {
						mapModePreferences: { modes: [{ mode, preference }], pool: [] },
					},
				});
			}

			await createGroup([1, 2, 3, 4]);
			await refreshSendouQInstance();

			expect(SendouQ.findOwnGroup(users.id(1))!.modePreferences).toEqual(
				expected,
			);
		});

		test("counts members' own preferences when only some of them share a team", async () => {
			await prefer(1, "TC");
			await createTeam([1, 2, 3], "RM");

			await createGroup([1, 2, 3, 4]);
			await refreshSendouQInstance();

			expect(SendouQ.findOwnGroup(users.id(1))!.modePreferences).toEqual([
				"TC",
			]);
		});
	});

	describe("previewGroups", () => {
		beforeEach(async () => {
			await users.create(12);
		});

		test("returns empty array when no groups exist", async () => {
			await refreshSendouQInstance();

			const groups = SendouQ.previewGroups(users.id(1));

			expect(groups).toEqual([]);
		});

		test("censors members for full groups", async () => {
			await createGroup([1, 2, 3, 4]);
			await refreshSendouQInstance();

			const groups = SendouQ.previewGroups(users.id(1));

			expect(groups).toHaveLength(1);
			expect(groups[0].members).toBeUndefined();
		});

		test("shows members for partial groups", async () => {
			await createGroup([1, 2]);
			await refreshSendouQInstance();

			const groups = SendouQ.previewGroups(users.id(1));

			expect(groups).toHaveLength(1);
			expect(groups[0].members).toBeDefined();
			expect(groups[0].members).toHaveLength(2);
		});

		test("removes inviteCode and chatRoomId from all groups", async () => {
			await createGroup([1, 2]);
			await createGroup([3, 4, 5, 6]);
			await refreshSendouQInstance();

			const groups = SendouQ.previewGroups(users.id(1));

			expect(groups).toHaveLength(2);
			for (const group of groups) {
				expect(group).not.toHaveProperty("inviteCode");
				expect(group).not.toHaveProperty("chatRoomId");
			}
		});

		test("applies correct censoring for mix of full and partial groups", async () => {
			await createGroup([1, 2]);
			await createGroup([3, 4, 5, 6]);
			await createGroup([7, 8, 9]);
			await refreshSendouQInstance();

			const groups = SendouQ.previewGroups(users.id(1));

			expect(groups).toHaveLength(3);

			const partialGroups = groups.filter((g) => g.members !== undefined);
			const fullGroups = groups.filter((g) => g.members === undefined);

			expect(partialGroups).toHaveLength(2);
			expect(fullGroups).toHaveLength(1);
		});

		test("censors tier and sets tier range for full groups", async () => {
			await createGroup([1, 2, 3, 4]);
			await createGroup([5, 6]);
			await refreshSendouQInstance();

			const groups = SendouQ.previewGroups(users.id(1));

			const fullGroup = groups.find((g) => g.members === undefined);
			const partialGroup = groups.find((g) => g.members !== undefined);

			expect(fullGroup?.tier).toBeNull();
			expect(fullGroup?.tierRange).toBeDefined();

			expect(fullGroup?.tierRange?.range).toEqual([
				{ name: "IRON", isPlus: false },
				{ name: "LEVIATHAN", isPlus: true },
			]);
			expect(fullGroup?.tierRange?.diff).toEqual([0, 0]);

			expect(partialGroup?.tier).toBeDefined();
			expect(partialGroup?.tierRange).toBeNull();
		});

		describe("tier sorting", () => {
			test("sorts full groups by tier when viewer has a tier", async () => {
				await createSkill(1, 1000);
				await createSkill(2, 500);
				await createSkill(3, 500);
				await createSkill(4, 500);
				await createSkill(5, 500);
				await createSkill(6, 2000);
				await createSkill(7, 2000);
				await createSkill(8, 2000);
				await createSkill(9, 2000);
				await refreshUserSkills(1);

				const group2Id = await createGroup([6, 7, 8, 9]);
				const group1Id = await createGroup([2, 3, 4, 5]);
				await alignLatestActionAt([group1Id, group2Id]);
				await refreshSendouQInstance();

				const groups = SendouQ.previewGroups(users.id(1));

				expect(groups).toHaveLength(2);
				expect(groups[0].id).toBe(group1Id);
				expect(groups[1].id).toBe(group2Id);
			});

			test("sorts partial groups by tier relative to viewer", async () => {
				await createSkill(1, 1000);
				await createSkill(2, 500);
				await createSkill(3, 2000);
				await createSkill(4, 1050);
				await refreshUserSkills(1);

				const g3Id = await createGroup([3]);
				const g2Id = await createGroup([2]);
				const g4Id = await createGroup([4]);
				await alignLatestActionAt([g4Id, g2Id, g3Id]);
				await refreshSendouQInstance();

				const groups = SendouQ.previewGroups(users.id(1));

				expect(groups).toHaveLength(3);
				expect(groups[0].members![0].id).toBe(users.id(4));
			});

			test.each([
				{ why: "the full group joined first", fullGroupJoinsFirst: true },
				{ why: "the full group joined last", fullGroupJoinsFirst: false },
			])(
				"full groups are sorted last regardless of tier: $why",
				async ({ fullGroupJoinsFirst }) => {
					await createSkill(1, 1000);
					await createSkill(2, 1000);
					await createSkill(3, 1000);
					await createSkill(4, 1000);
					await createSkill(5, 1000);
					await createSkill(6, 500);
					await refreshUserSkills(1);

					const [fullGroupId, partialGroupId] = fullGroupJoinsFirst
						? [await createGroup([2, 3, 4, 5]), await createGroup([6])]
						: [
								await createGroup([6]),
								await createGroup([2, 3, 4, 5]),
							].reverse();
					await refreshSendouQInstance();

					const groups = SendouQ.previewGroups(users.id(1));

					expect(groups.map((group) => group.id)).toEqual([
						partialGroupId,
						fullGroupId,
					]);
				},
			);

			test("handles viewer without skill gracefully", async () => {
				await createSkill(2, 500);
				await createSkill(3, 2000);
				await refreshUserSkills(1);

				await createGroup([2]);
				await createGroup([3]);
				await refreshSendouQInstance();

				const groups = SendouQ.previewGroups(users.id(1));

				expect(groups).toHaveLength(2);
			});

			test("shows a viewer without a tier the most recently active groups first", async () => {
				await createSkill(2, 1000);
				await createSkill(3, 2000);
				await refreshUserSkills(1);

				const olderGroupId = await createGroup([2]);
				const newerGroupId = await createGroup([3]);
				const now = Temporal.Now.instant();
				await backdate("Group", olderGroupId, {
					latestActionAt: now.subtract({ seconds: 100 }),
				});
				await backdate("Group", newerGroupId, {
					latestActionAt: now.subtract({ seconds: 50 }),
				});
				await refreshSendouQInstance();

				const groups = SendouQ.previewGroups(users.id(1));

				expect(groups.map((group) => group.id)).toEqual([
					newerGroupId,
					olderGroupId,
				]);
			});
		});
	});

	describe("lookingGroups", () => {
		describe("filtering", () => {
			beforeEach(async () => {
				await users.create(20);
			});

			test("returns empty array when user not in a group", async () => {
				await createGroup([1, 2, 3, 4]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(5));

				expect(groups).toEqual([]);
			});

			test("only returns ACTIVE groups", async () => {
				await createGroup([1]);
				await createGroup([2], { status: "PREPARING" });
				const group3 = await createGroup([3]);
				await SQGroupRepository.setAsInactive(group3);
				await createGroup([4], { status: "ACTIVE" });
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups).toHaveLength(1);
				expect(groups[0].members![0].id).toBe(users.id(4));
			});

			test("only returns groups without matchId", async () => {
				await createGroup([1, 2, 3, 4]);
				await SQMatchFactory.create({
					alphaUserIds: userIds([5, 6, 7, 8]),
					bravoUserIds: userIds([9, 10, 11, 12]),
				});
				const lookingGroup = await createGroup([13, 14, 15, 16]);

				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups).toHaveLength(1);
				expect(groups[0].id).toBe(lookingGroup);
			});

			test("excludes own group from results", async () => {
				await createGroup([1, 2]);
				await createGroup([3, 4]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups).toHaveLength(1);
				expect(groups[0].members?.some((m) => m.id === users.id(1))).toBe(
					false,
				);
			});

			test("own group size 4 only shows size 4 groups", async () => {
				await createGroup([1, 2, 3, 4]);
				await createGroup([5]);
				await createGroup([6, 7]);
				await createGroup([8, 9, 10]);
				await createGroup([11, 12, 13, 14]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups).toHaveLength(1);
				expect(groups[0].members).toBeUndefined();
			});

			test("own group size 3 only shows size 1 groups", async () => {
				await createGroup([1, 2, 3]);
				await createGroup([4]);
				await createGroup([5, 6]);
				await createGroup([7, 8, 9]);
				await createGroup([10, 11, 12, 13]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups).toHaveLength(1);
				expect(groups[0].members).toHaveLength(1);
				expect(groups[0].members![0].id).toBe(users.id(4));
			});

			test("own group size 2 shows size 1 and 2 groups", async () => {
				await createGroup([1, 2]);
				await createGroup([3]);
				await createGroup([4, 5]);
				await createGroup([6, 7, 8]);
				await createGroup([9, 10, 11, 12]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups).toHaveLength(2);
				const groupSizes = groups.map((g) => g.members!.length);
				expect(groupSizes).toContain(1);
				expect(groupSizes).toContain(2);
			});

			test("own group size 1 shows size 1, 2, and 3 groups", async () => {
				await createGroup([1]);
				await createGroup([2]);
				await createGroup([3, 4]);
				await createGroup([5, 6, 7]);
				await createGroup([8, 9, 10, 11]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups).toHaveLength(3);
				const groupSizes = groups.map((g) => g.members!.length);
				expect(groupSizes).toContain(1);
				expect(groupSizes).toContain(2);
				expect(groupSizes).toContain(3);
			});
		});

		describe("replay detection", () => {
			beforeEach(async () => {
				await users.create(12);
			});

			test("marks group as replay when 3+ members overlap", async () => {
				await playOutMatchBetween([1, 2, 3, 4], [5, 6, 7, 8]);

				await createGroup([1, 2, 3, 4]);
				await createGroup([5, 6, 7, 8]);
				await createGroup([9, 10, 11, 12]);

				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				const fullGroups = groups.filter((g) => g.members === undefined);
				expect(fullGroups.some((g) => g.isReplay)).toBe(true);
			});

			test("marks a full group as a replay when exactly three of its members were recent opponents", async () => {
				await playOutMatchBetween([1, 2, 3, 4], [5, 6, 7, 8]);

				await createGroup([1, 2, 3, 4]);
				const replayGroupId = await createGroup([5, 6, 7, 9]);
				await refreshSendouQInstance();

				const [group] = SendouQ.lookingGroups(users.id(1));

				expect(group.id).toBe(replayGroupId);
				expect(group.isReplay).toBe(true);
			});

			test("marks a replay for a player who was on the bravo side of the match", async () => {
				await playOutMatchBetween([1, 2, 3, 4], [5, 6, 7, 8]);

				await createGroup([5, 6, 7, 8]);
				await createGroup([1, 2, 3, 4]);
				await refreshSendouQInstance();

				const [group] = SendouQ.lookingGroups(users.id(5));

				expect(group.isReplay).toBe(true);
			});

			test("does not mark a group as a replay over a match the viewer was not in", async () => {
				await playOutMatchBetween([1, 2, 3, 4], [5, 6, 7, 8]);

				await createGroup([9, 10, 11, 12]);
				await createGroup([1, 2, 3, 4]);
				await refreshSendouQInstance();

				const [group] = SendouQ.lookingGroups(users.id(9));

				expect(group.isReplay).toBe(false);
			});

			test("does not mark as replay when less than 3 members overlap", async () => {
				await playOutMatchBetween([1, 2, 3, 4], [5, 6, 7, 8]);

				await createGroup([1, 2, 3, 4]);
				await createGroup([5, 6, 9, 10]);

				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				for (const group of groups) {
					expect(group.isReplay).toBe(false);
				}
			});

			test("all groups have isReplay false when no recent matches", async () => {
				await createGroup([1]);
				await createGroup([2]);
				await createGroup([3]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				for (const group of groups) {
					expect(group.isReplay).toBe(false);
				}
			});

			test("non-full groups do not have isReplay even with 3+ overlapping members", async () => {
				await playOutMatchBetween([1, 2, 3, 4], [5, 6, 7, 8]);

				await createGroup([1]);
				await createGroup([5, 6, 7]);

				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				const partialGroup = groups.find((g) =>
					g.members?.some((m) => m.id === users.id(5)),
				);
				expect(partialGroup?.isReplay).toBe(false);
			});
		});

		describe("censoring", () => {
			beforeEach(async () => {
				await users.create(12);
			});

			test("full groups have members undefined", async () => {
				await createGroup([1, 2, 3, 4]);
				await createGroup([5, 6, 7, 8]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				const fullGroup = groups.find((g) => g.members === undefined);
				expect(fullGroup).toBeDefined();
			});

			test("partial groups have members visible", async () => {
				await createGroup([1]);
				await createGroup([2, 3]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				const partialGroup = groups.find((g) => g.members?.length === 2);
				expect(partialGroup).toBeDefined();
				expect(partialGroup?.members).toHaveLength(2);
			});

			test("flags a full group as avoiding Splattercolor Screen when one of its members does", async () => {
				await UserFactory.grant(users.id(6), { noScreen: "ENABLED" });
				await createGroup([1, 2, 3, 4]);
				await createGroup([5, 6, 7, 8]);
				await refreshSendouQInstance();

				const [group] = SendouQ.lookingGroups(users.id(1));

				expect(group.noScreen).toBe(true);
			});

			test("shows a member without enough rated matches as still calculating their tier", async () => {
				await createSkill(2, 1000);
				await refreshUserSkills(1);
				await createGroup([1]);
				await createGroup([2, 3]);
				await refreshSendouQInstance();

				const [group] = SendouQ.lookingGroups(users.id(1));
				const skillOf = (position: number) =>
					group.members!.find((member) => member.id === users.id(position))!
						.skill;

				expect(skillOf(2)).toMatchObject({ tier: expect.any(Object) });
				expect(skillOf(3)).toBe("CALCULATING");
			});

			test("inviteCode and chatRoomId removed from all groups", async () => {
				await createGroup([1]);
				await createGroup([2]);
				await createGroup([3, 4, 5, 6]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				for (const group of groups) {
					expect(group).not.toHaveProperty("inviteCode");
					expect(group).not.toHaveProperty("chatRoomId");
				}
			});
		});

		describe("skill-based sorting", () => {
			beforeEach(async () => {
				await users.create(12);
			});

			test("groups with closer skill sorted first", async () => {
				await createSkill(1, 1000);
				await createSkill(2, 1050);
				await createSkill(3, 500);
				await createSkill(4, 2000);
				await refreshUserSkills(1);

				await alignLatestActionAt([
					await createGroup([1]),
					await createGroup([4]),
					await createGroup([3]),
					await createGroup([2]),
				]);

				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups[0].members![0].id).toBe(users.id(2));
			});

			test("full groups sorted by average skill", async () => {
				await createSkill(1, 1000);
				await createSkill(2, 1000);
				await createSkill(3, 1000);
				await createSkill(4, 1000);
				await createSkill(5, 1000);
				await createSkill(6, 1000);
				await createSkill(7, 1000);
				await createSkill(8, 1000);
				await createSkill(9, 500);
				await createSkill(10, 500);
				await createSkill(11, 500);
				await createSkill(12, 500);
				await refreshUserSkills(1);

				const ownGroup = await createGroup([1, 2, 3, 4]);
				const fartherGroup = await createGroup([9, 10, 11, 12]);
				const closerGroup = await createGroup([5, 6, 7, 8]);
				await alignLatestActionAt([ownGroup, fartherGroup, closerGroup]);

				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups.map((group) => group.id)).toEqual([
					closerGroup,
					fartherGroup,
				]);
			});

			test("full group one sub-tier away sorted above full group six sub-tiers away", async () => {
				await rankOnSubTierLadder();

				await createGroup([1, 2, 3, 4]);
				const farTierGroupId = await createGroup([9, 10, 11, 12]);
				const adjacentTierGroupId = await createGroup([5, 6, 7, 8]);
				await alignLatestActionAt([adjacentTierGroupId, farTierGroupId]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups).toHaveLength(2);

				const adjacentTierGroup = groups.find(
					(g) => g.id === adjacentTierGroupId,
				)!;
				const farTierGroup = groups.find((g) => g.id === farTierGroupId)!;
				expect(adjacentTierGroup.tierRange?.diff).toEqual([-1, 1]);
				expect(farTierGroup.tier).toMatchObject({
					name: "SILVER",
					isPlus: false,
				});

				expect(groups[0].id).toBe(adjacentTierGroupId);
			});

			test("sorts non-full groups by how close their tier is to the viewer's", async () => {
				await rankOnSubTierLadder();

				await createGroup([4]);
				const adjacentTierGroupId = await createGroup([5]);
				const farTierGroupId = await createGroup([9]);
				await alignLatestActionAt([adjacentTierGroupId, farTierGroupId]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(4));

				expect(groups.map((group) => group.id)).toEqual([
					adjacentTierGroupId,
					farTierGroupId,
				]);
			});

			test("shows a non-full group's exact tier even when it is close to the viewer's", async () => {
				await rankOnSubTierLadder();

				await createGroup([4]);
				await createGroup([5]);
				await refreshSendouQInstance();

				const [group] = SendouQ.lookingGroups(users.id(4));

				expect(group.tier).toMatchObject({ name: "PLATINUM", isPlus: true });
				expect(group.tierRange).toBeNull();
			});

			test("newer groups sorted first when skill is equal", async () => {
				await createSkill(1, 1000);
				await createSkill(2, 1000);
				await createSkill(3, 1000);

				const group1Id = await createGroup([2]);
				const group2Id = await createGroup([3]);

				const now = Temporal.Now.instant();
				await backdate("Group", group1Id, {
					latestActionAt: now.subtract({ seconds: 100 }),
				});
				await backdate("Group", group2Id, {
					latestActionAt: now.subtract({ seconds: 50 }),
				});

				await createGroup([1]);
				await refreshSendouQInstance();

				const groups = SendouQ.lookingGroups(users.id(1));

				expect(groups[0].members![0].id).toBe(users.id(3));
				expect(groups[1].members![0].id).toBe(users.id(2));
			});
		});
	});

	describe("mapMatch", () => {
		beforeEach(async () => {
			await users.create(8);
		});

		test("counts players with the current map in their pool as its voters", async () => {
			await pooling(1, "SZ", [1, 2]);
			await pooling(5, "SZ", [3]);

			const match = await mapMatchOn({ mode: "SZ", stageId: 1 });

			expect(match.mapList[0].voters.map((voter) => voter.id)).toEqual([
				users.id(1),
			]);
		});

		test("counts only the picking group's players as voters of a map one group picked", async () => {
			await pooling(1, "SZ", [1]);
			await pooling(5, "SZ", [1]);

			const match = await mapMatchOn(
				{ mode: "SZ", stageId: 1 },
				{ pickedBy: "BRAVO" },
			);

			expect(match.mapList[0].voters.map((voter) => voter.id)).toEqual([
				users.id(5),
			]);
		});

		test("names voters only for the map being played", async () => {
			await pooling(1, "SZ", [1, 2, 3]);
			const { id } = await SQMatchFactory.create(
				{
					alphaUserIds: userIds([1, 2, 3, 4]),
					bravoUserIds: userIds([5, 6, 7, 8]),
					mapList: ([1, 2, 3] as const).map((stageId) => ({
						mode: "SZ",
						stageId,
						source: "BOTH",
					})),
				},
				{ reportedMapCount: 1 },
			);

			const match = SendouQ.mapMatch((await SQMatchRepository.findById(id))!);

			expect(match.mapList.map((map) => map.voters.length)).toEqual([0, 1, 0]);
		});

		test("leaves out a pool of a mode its owner avoids", async () => {
			await pooling(1, "SZ", [1], "AVOID");

			const match = await mapMatchOn({ mode: "SZ", stageId: 1 });

			expect(match.mapList[0].voters).toEqual([]);
		});

		test("counts a team's group on the team's pool rather than its members' own", async () => {
			await TeamFactory.create(
				{ memberUserIds: userIds([1, 2, 3, 4]) },
				{
					mapModePreferences: {
						modes: [{ mode: "SZ", preference: "PREFER" }],
						pool: [{ mode: "SZ", stages: [1] }],
					},
				},
			);
			await pooling(1, "SZ", [2]);

			const match = await mapMatchOn({ mode: "SZ", stageId: 1 });

			expect(match.mapList[0].voters.map((voter) => voter.id)).toEqual(
				userIds([1, 2, 3, 4]),
			);
		});

		test("shows what the concluded match did to each player's SP", async () => {
			for (const position of [1, 2, 3, 4, 5, 6, 7, 8]) {
				await createSkill(position, 25);
			}
			const { id } = await playOutMatchBetween([1, 2, 3, 4], [5, 6, 7, 8]);
			await refreshSendouQInstance();

			const match = SendouQ.mapMatch((await SQMatchRepository.findById(id))!);

			const winner = match.groupAlpha.members[0].skillDifference;
			const loser = match.groupBravo.members[0].skillDifference;
			invariant(winner?.calculated && loser?.calculated, "not calculated");

			expect(winner.spDiff).toBeGreaterThan(0);
			expect(loser.spDiff).toBeLessThan(0);
			expect(match.groupAlpha.skillDifference?.calculated).toBe(false);
		});

		test("shows a player their own group's chat but not the other group's", async () => {
			const match = await unmappedMatch();

			const asAlpha = SendouQ.mapMatch(match, await viewer(2));
			const asBravo = SendouQ.mapMatch(match, await viewer(5));

			expect(asAlpha.groupAlpha.chatRoomId).toEqual(expect.any(Number));
			expect(asAlpha.groupBravo.chatRoomId).toBeUndefined();
			expect(asBravo.groupBravo.chatRoomId).toEqual(expect.any(Number));
			expect(asBravo.groupAlpha.chatRoomId).toBeUndefined();
		});

		test("shows the players of a recent match the match chat and each other's friend codes", async () => {
			const match = SendouQ.mapMatch(await unmappedMatch(), await viewer(2));

			expect(match.chatRoomId).toEqual(expect.any(Number));
			expect(match.groupBravo.members[0].friendCode).toEqual(
				expect.any(String),
			);
		});

		test("hides the match chat and friend codes from someone outside the match", async () => {
			const match = SendouQ.mapMatch(await unmappedMatch());

			expect(match.chatRoomId).toBeUndefined();
			expect(
				[...match.groupAlpha.members, ...match.groupBravo.members].map(
					(member) => member.friendCode,
				),
			).toEqual(Array(8).fill(undefined));
		});

		test("shows which players have voted to keep playing after the match", async () => {
			const { id, alphaGroup } = await playOutMatchBetween(
				[1, 2, 3, 4],
				[5, 6, 7, 8],
			);
			await GroupMatchContinueVoteFactory.create({
				userId: users.id(1),
				groupId: alphaGroup.id,
			});
			await refreshSendouQInstance();

			const match = SendouQ.mapMatch((await SQMatchRepository.findById(id))!);
			const isContinuingOf = (position: number) =>
				match.groupAlpha.members.find(
					(member) => member.id === users.id(position),
				)!.isContinuing;

			expect(isContinuingOf(1)).toBe(true);
			expect(isContinuingOf(2)).toBeNull();
		});

		test("shows the tiers snapshotted when the match was made", async () => {
			const match = await mapMatchOn({ mode: "SZ", stageId: 1 });

			expect(match.groupAlpha.tier).toEqual({ name: "GOLD", isPlus: false });
			expect(match.groupAlpha.members[0].tier).toEqual({
				name: "GOLD",
				isPlus: false,
			});
		});
	});
});

describe("sqRedirectIfNeeded", () => {
	type QueueState =
		| "NO_GROUP"
		| "PREPARING"
		| "LOOKING"
		| "READY_CHECK"
		| "MATCH";
	type Location = Parameters<typeof sqRedirectIfNeeded>[0]["currentLocation"];

	beforeEach(async () => {
		await users.create(8);
	});

	/** Puts user 1 in the given state of the queue, returning the id of their match when in one. */
	const enterQueue = async (state: QueueState) => {
		let matchId: number | undefined;

		if (state === "PREPARING") {
			await createGroup([1], { status: "PREPARING" });
		} else if (state === "LOOKING") {
			await createGroup([1]);
		} else if (state === "READY_CHECK") {
			await SQReadyCheckFactory.create({
				alphaGroupId: await createGroup([1, 2, 3, 4]),
				bravoGroupId: await createGroup([5, 6, 7, 8]),
				confirmedByUserId: users.id(1),
			});
		} else if (state === "MATCH") {
			matchId = (
				await SQMatchFactory.create({
					alphaUserIds: userIds([1, 2, 3, 4]),
					bravoUserIds: userIds([5, 6, 7, 8]),
				})
			).id;
		}

		await refreshSendouQInstance();

		return matchId;
	};

	/** Where user 1 opening the page gets redirected to, null when they stay. */
	const redirectFrom = async (currentLocation: Location) => {
		try {
			await sqRedirectIfNeeded({
				ownGroup: SendouQ.findOwnGroup(users.id(1)),
				currentLocation,
			});
			return null;
		} catch (error) {
			if (error instanceof Response) return error.headers.get("Location");
			throw error;
		}
	};

	test.each([
		["NO_GROUP", "default"],
		["PREPARING", "preparing"],
		["LOOKING", "looking"],
		["READY_CHECK", "ready"],
		["MATCH", "match"],
	] satisfies Array<[QueueState, Location]>)(
		"keeps a user in state %s on the %s page",
		async (state, location) => {
			await enterQueue(state);

			expect(await redirectFrom(location)).toBeNull();
		},
	);

	test.each([
		["NO_GROUP", "looking", SENDOUQ_PAGE],
		["NO_GROUP", "preparing", SENDOUQ_PAGE],
		["NO_GROUP", "ready", SENDOUQ_PAGE],
		["NO_GROUP", "match", SENDOUQ_PAGE],
		["LOOKING", "default", SENDOUQ_LOOKING_PAGE],
		["LOOKING", "preparing", SENDOUQ_LOOKING_PAGE],
		["LOOKING", "match", SENDOUQ_LOOKING_PAGE],
		["PREPARING", "looking", SENDOUQ_PREPARING_PAGE],
		["READY_CHECK", "looking", SENDOUQ_READY_PAGE],
	] satisfies Array<[QueueState, Location, string]>)(
		"sends a user in state %s from the %s page to %s",
		async (state, location, expected) => {
			await enterQueue(state);

			expect(await redirectFrom(location)).toBe(expected);
		},
	);

	test("sends a user in a match from the looking page to the match", async () => {
		const matchId = await enterQueue("MATCH");

		expect(await redirectFrom("looking")).toBe(sendouQMatchPage(matchId!));
	});

	describe("after the season has ended", () => {
		beforeEach(() => {
			mockSeasonCurrent.mockReturnValue(null);
		});

		test("takes a group still looking out of the queue and sends its members to the front page", async () => {
			await enterQueue("LOOKING");

			expect(await redirectFrom("looking")).toBe(SENDOUQ_PAGE);
			expect(SendouQ.findOwnGroup(users.id(1))).toBeUndefined();
		});

		test("keeps a group in a match on the match page so the match can still be reported", async () => {
			await enterQueue("MATCH");

			expect(await redirectFrom("match")).toBeNull();
		});

		test("calls off a running ready check so the other group goes back to looking", async () => {
			await enterQueue("READY_CHECK");

			expect(await redirectFrom("ready")).toBe(SENDOUQ_PAGE);
			expect(SendouQ.findOwnGroup(users.id(5))?.status).toBe("ACTIVE");
		});

		test("sends a user without a group to the front page", async () => {
			await enterQueue("NO_GROUP");

			expect(await redirectFrom("looking")).toBe(SENDOUQ_PAGE);
		});
	});
});

/** A fresh match between the first four users and the rest, as the database returns it. */
const unmappedMatch = async () => {
	const { id } = await SQMatchFactory.create({
		alphaUserIds: userIds([1, 2, 3, 4]),
		bravoUserIds: userIds([5, 6, 7, 8]),
	});
	await refreshSendouQInstance();

	const match = await SQMatchRepository.findById(id);
	invariant(match, "Match not found");

	return match;
};

const viewer = async (position: number) => {
	const user = await UserRepository.findLeanById(users.id(position));
	invariant(user, "User not found");

	return user;
};

/** The match page's view of a match played on one known map, its first four users against the rest. */
/** Maps a match of users 1-4 against 5-8 on one map, picked by both groups unless `pickedBy` one of them. */
const mapMatchOn = async (
	map: { mode: ModeShort; stageId: StageId },
	{ pickedBy }: { pickedBy?: "ALPHA" | "BRAVO" } = {},
) => {
	const { id } = await SQMatchFactory.create({
		alphaUserIds: userIds([1, 2, 3, 4]),
		bravoUserIds: userIds([5, 6, 7, 8]),
		mapList: [{ ...map, source: "BOTH" }],
	});
	await refreshSendouQInstance();

	const match = await SQMatchRepository.findById(id);
	invariant(match, "Match not found");

	if (!pickedBy) return SendouQ.mapMatch(match);

	// a group's id only exists once the factory made it, so its pick is set on the match read back
	const pickerGroup =
		pickedBy === "ALPHA" ? match.groupAlpha : match.groupBravo;
	return SendouQ.mapMatch({
		...match,
		mapList: match.mapList.map((mapListMap) => ({
			...mapListMap,
			source: String(pickerGroup.id),
		})),
	});
};

/** Ranks users 1-4 DIAMOND, 5-8 PLATINUM+ (one sub-tier below) and 9-12 SILVER (six sub-tiers below). */
const rankOnSubTierLadder = async () => {
	const mus = [
		// users 1-4 -> DIAMOND
		97, 96, 95, 94,
		// users 5-8 -> PLATINUM+ (one sub-tier below)
		93, 92, 91, 90,
		// users 9-12 -> SILVER (six sub-tiers below)
		76, 75, 74, 73,
		// rest of the ladder so every sub-tier cutoff lands on a distinct ordinal
		99, 98, 89, 88, 87, 86, 85, 84, 83, 82, 81, 80, 79, 78, 77, 72, 71, 70, 69,
		68, 67, 66, 65, 64, 63, 62, 61, 60,
	];
	await users.create(mus.length);
	for (const [i, mu] of mus.entries()) {
		await createSkill(i + 1, mu);
	}
	await refreshUserSkills(1);
};

/** Leaves both groups inactive with a freshly concluded match between them. */
const playOutMatchBetween = (
	alphaPositions: number[],
	bravoPositions: number[],
) =>
	SQMatchFactory.create(
		{
			alphaUserIds: userIds(alphaPositions),
			bravoUserIds: userIds(bravoPositions),
		},
		{ isConcluded: true },
	);
