import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { actAs } from "~/db/seed/core/actAs";
import * as SkillFactory from "~/db/seed/factories/SkillFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as SQReportedWeaponFactory from "~/db/seed/factories/SQReportedWeaponFactory";
import * as TeamSkillFactory from "~/db/seed/factories/TeamSkillFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentReportedWeaponFactory from "~/db/seed/factories/TournamentReportedWeaponFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Seasons from "~/features/mmr/core/Seasons";
import { userIdsToIdentifier } from "~/features/mmr/mmr-utils";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { pinClockInsideSeason } from "~/features/sendouq/tests/season-clock";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import * as LeaderboardRepository from "./LeaderboardRepository.server";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "./leaderboards-constants";

const SEASON = Seasons.currentOrPrevious()!.nth;
const SEASON_RANGE = Seasons.nthToDateRange(SEASON);
const OVER_THRESHOLD = MATCHES_COUNT_NEEDED_FOR_LEADERBOARD + 1;
const IN_SEASON = SEASON_RANGE.starts;
const OUT_OF_SEASON = new Date(SEASON_RANGE.starts.getTime() - 60 * 1000);

/** Players of the tests' SendouQ groups. Weapon reports come from the first two. */
const users = UserFactory.pool();

const createSendouqMatch = (createdAt: Date) =>
	// played out so that the groups go inactive and the same users can queue again
	SQMatchFactory.create(
		{
			alphaUserIds: users.ids(4),
			bravoUserIds: users.ids().slice(4),
		},
		{ isConcluded: true, createdAt },
	);

/** A played tournament match, its two teams being the reporter and somebody else. */
const createTournamentMatch = async ({
	authorId,
	isFinalized,
}: {
	authorId: number;
	isFinalized: boolean;
}) => {
	const { matches } = await TournamentFactory.createPlayed(
		{ authorId, minMembersPerTeam: 1 },
		{
			playedOut: isFinalized ? "all" : 0,
			teamRosters: [[authorId], [users.id(4)]],
		},
	);

	return matches[0];
};

const reportSendouqWeapons = async (args: {
	userId: number;
	weaponSplId: MainWeaponId;
	count: number;
	matchCreatedAt?: Date;
}) => {
	const match = await createSendouqMatch(args.matchCreatedAt ?? IN_SEASON);

	await SQReportedWeaponFactory.createMany(args.count, (mapIndex) => ({
		groupMatchId: match.id,
		mapIndex,
		userId: args.userId,
		weaponSplId: args.weaponSplId,
	}));
};

const reportTournamentWeapons = async (args: {
	userId: number;
	weaponSplId: MainWeaponId;
	count: number;
	isFinalized?: boolean;
	createdAt?: Date;
}) => {
	const match = await createTournamentMatch({
		authorId: args.userId,
		isFinalized: args.isFinalized ?? true,
	});

	await TournamentReportedWeaponFactory.createMany(args.count, (mapIndex) => ({
		tournamentMatchId: match.id,
		mapIndex,
		userId: args.userId,
		weaponSplId: args.weaponSplId,
		createdAt: dateToDatabaseTimestamp(args.createdAt ?? IN_SEASON),
	}));
};

describe("findSeasonPopularUsersWeapon", () => {
	beforeEach(async () => {
		await users.create(FULL_GROUP_SIZE * 2);
	});

	test("returns user's most reported SendouQ weapon", async () => {
		await reportSendouqWeapons({
			userId: users.id(1),
			weaponSplId: 10,
			count: OVER_THRESHOLD,
		});

		const result =
			await LeaderboardRepository.findSeasonPopularUsersWeapon(SEASON);

		expect(result).toEqual({ [users.id(1)]: 10 });
	});

	test("requires more reports than the threshold", async () => {
		await reportSendouqWeapons({
			userId: users.id(1),
			weaponSplId: 10,
			count: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD,
		});

		const result =
			await LeaderboardRepository.findSeasonPopularUsersWeapon(SEASON);

		expect(result).toEqual({});
	});

	test("counts weapons reported in finalized tournaments", async () => {
		await reportTournamentWeapons({
			userId: users.id(1),
			weaponSplId: 1000,
			count: OVER_THRESHOLD,
		});

		const result =
			await LeaderboardRepository.findSeasonPopularUsersWeapon(SEASON);

		expect(result).toEqual({ [users.id(1)]: 1000 });
	});

	test("ignores weapons reported in unfinalized tournaments", async () => {
		await reportTournamentWeapons({
			userId: users.id(1),
			weaponSplId: 1000,
			count: OVER_THRESHOLD,
			isFinalized: false,
		});

		const result =
			await LeaderboardRepository.findSeasonPopularUsersWeapon(SEASON);

		expect(result).toEqual({});
	});

	test("combines SendouQ and tournament reports of the same weapon", async () => {
		const half = Math.ceil(OVER_THRESHOLD / 2);

		await reportSendouqWeapons({
			userId: users.id(1),
			weaponSplId: 10,
			count: half,
		});
		await reportTournamentWeapons({
			userId: users.id(1),
			weaponSplId: 10,
			count: OVER_THRESHOLD - half,
		});

		const result =
			await LeaderboardRepository.findSeasonPopularUsersWeapon(SEASON);

		expect(result).toEqual({ [users.id(1)]: 10 });
	});

	test("picks the most reported weapon across both sources", async () => {
		await reportSendouqWeapons({
			userId: users.id(1),
			weaponSplId: 0,
			count: OVER_THRESHOLD + 1,
		});
		await reportSendouqWeapons({
			userId: users.id(1),
			weaponSplId: 10,
			count: OVER_THRESHOLD - 3,
		});
		await reportTournamentWeapons({
			userId: users.id(1),
			weaponSplId: 10,
			count: OVER_THRESHOLD - 3,
		});

		const result =
			await LeaderboardRepository.findSeasonPopularUsersWeapon(SEASON);

		expect(result).toEqual({ [users.id(1)]: 10 });
	});

	test("returns weapons of multiple users", async () => {
		await reportSendouqWeapons({
			userId: users.id(1),
			weaponSplId: 10,
			count: OVER_THRESHOLD,
		});
		await reportTournamentWeapons({
			userId: users.id(2),
			weaponSplId: 1000,
			count: OVER_THRESHOLD,
		});

		const result =
			await LeaderboardRepository.findSeasonPopularUsersWeapon(SEASON);

		expect(result).toEqual({ [users.id(1)]: 10, [users.id(2)]: 1000 });
	});

	test("ignores reports outside the season", async () => {
		await reportSendouqWeapons({
			userId: users.id(1),
			weaponSplId: 10,
			count: OVER_THRESHOLD,
			matchCreatedAt: OUT_OF_SEASON,
		});
		await reportTournamentWeapons({
			userId: users.id(2),
			weaponSplId: 1000,
			count: OVER_THRESHOLD,
			createdAt: OUT_OF_SEASON,
		});

		const result =
			await LeaderboardRepository.findSeasonPopularUsersWeapon(SEASON);

		expect(result).toEqual({});
	});
});

describe("LeaderboardRepository.findTeamLeaderboardBySeason", () => {
	pinClockInsideSeason();

	/** The two rosters share three of their players, both beating the third one. */
	const topRoster = () => [users.id(1), users.id(2), users.id(3), users.id(4)];
	const sharedPlayersRoster = () => [
		users.id(1),
		users.id(2),
		users.id(3),
		users.id(9),
	];
	const beatenRoster = () => [
		users.id(5),
		users.id(6),
		users.id(7),
		users.id(8),
	];
	/** Three players of the top roster with one who never played SendouQ. */
	const notEnoughSetsRoster = () => [
		users.id(1),
		users.id(2),
		users.id(3),
		users.id(10),
	];
	/** Shares two players with the roster short on sets, its own two also never having played SendouQ. */
	const otherNotEnoughSetsRoster = () => [
		users.id(1),
		users.id(2),
		users.id(11),
		users.id(12),
	];

	const playSeasonInWith = async (alphaUserIds: number[]) => {
		for (let i = 0; i < MATCHES_COUNT_NEEDED_FOR_LEADERBOARD; i++) {
			await SQMatchFactory.create(
				{ alphaUserIds, bravoUserIds: beatenRoster() },
				{ isConcluded: true, createdAt: IN_SEASON },
			);
		}
	};

	const skipTeam = (userIds: number[]) =>
		actAs(users.id(1), () =>
			LeaderboardRepository.insertTeamSkip({
				season: SEASON,
				identifier: userIdsToIdentifier(userIds),
			}),
		);

	const placements = async () =>
		(
			await LeaderboardRepository.findTeamLeaderboardBySeason({
				season: SEASON,
				onlyOneEntryPerUser: true,
			})
		).map((entry) => [entry.identifier, entry.placementRank]);

	const playTournamentsWith = (userIds: number[], { mu }: { mu: number }) =>
		TeamSkillFactory.create({
			identifier: userIdsToIdentifier(userIds),
			season: SEASON,
			mu,
			sigma: 1,
			matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD,
		});

	const allRostersPlacements = async () =>
		(
			await LeaderboardRepository.findTeamLeaderboardBySeason({
				season: SEASON,
				onlyOneEntryPerUser: false,
			})
		).map((entry) => [entry.identifier, entry.placementRank, entry.isSkipped]);

	beforeEach(async () => {
		await users.create(12);
		await playSeasonInWith(topRoster());
		await playSeasonInWith(sharedPlayersRoster());
	});

	test("shows only the highest placing roster of each player", async () => {
		expect(await placements()).toEqual([
			[userIdsToIdentifier(topRoster()), 1],
			[userIdsToIdentifier(beatenRoster()), 2],
		]);
	});

	test("keeps a skipped team in its spot without a placement, freeing its players' other roster", async () => {
		await skipTeam(topRoster());

		expect(await placements()).toEqual([
			[userIdsToIdentifier(topRoster()), null],
			[userIdsToIdentifier(sharedPlayersRoster()), 1],
			[userIdsToIdentifier(beatenRoster()), 2],
		]);
	});

	test("keeps a roster with players short on SendouQ sets in its spot without a placement, naming them", async () => {
		await playTournamentsWith(notEnoughSetsRoster(), { mu: 100 });

		const leaderboard = await LeaderboardRepository.findTeamLeaderboardBySeason(
			{ season: SEASON, onlyOneEntryPerUser: true },
		);

		expect(
			leaderboard.map((entry) => [
				entry.identifier,
				entry.placementRank,
				entry.userIdsWithoutEnoughSets,
			]),
		).toEqual([
			[userIdsToIdentifier(notEnoughSetsRoster()), null, [users.id(10)]],
			[userIdsToIdentifier(topRoster()), 1, []],
			[userIdsToIdentifier(beatenRoster()), 2, []],
		]);
	});

	test("hides a roster short on SendouQ sets whose players already place higher with another roster", async () => {
		await playTournamentsWith(notEnoughSetsRoster(), { mu: 0 });

		expect(await placements()).toEqual([
			[userIdsToIdentifier(topRoster()), 1],
			[userIdsToIdentifier(beatenRoster()), 2],
		]);
	});

	test("hides a roster short on SendouQ sets sharing players with a higher one short on sets", async () => {
		await playTournamentsWith(notEnoughSetsRoster(), { mu: 100 });
		await playTournamentsWith(otherNotEnoughSetsRoster(), { mu: 90 });

		expect(await placements()).toEqual([
			[userIdsToIdentifier(notEnoughSetsRoster()), null],
			[userIdsToIdentifier(topRoster()), 1],
			[userIdsToIdentifier(beatenRoster()), 2],
		]);
	});

	test("places a skipped team normally on the all rosters leaderboard", async () => {
		await skipTeam(topRoster());

		expect(await allRostersPlacements()).toEqual([
			[userIdsToIdentifier(topRoster()), 1, false],
			[userIdsToIdentifier(sharedPlayersRoster()), 2, false],
			[userIdsToIdentifier(beatenRoster()), 3, false],
		]);
	});

	test("leaves out a roster with a placeholder player", async () => {
		const placeholder = await UserFactory.createPlaceholder();
		await playTournamentsWith(
			[users.id(10), users.id(11), users.id(12), placeholder.id],
			{
				mu: 100,
			},
		);

		expect(await allRostersPlacements()).toEqual([
			[userIdsToIdentifier(topRoster()), 1, false],
			[userIdsToIdentifier(sharedPlayersRoster()), 2, false],
			[userIdsToIdentifier(beatenRoster()), 3, false],
		]);
	});

	test("gives a team its placement back when it is unskipped", async () => {
		await skipTeam(topRoster());
		await LeaderboardRepository.deleteTeamSkip({
			season: SEASON,
			identifier: userIdsToIdentifier(topRoster()),
		});

		expect(await placements()).toEqual([
			[userIdsToIdentifier(topRoster()), 1],
			[userIdsToIdentifier(beatenRoster()), 2],
		]);
	});

	describe("after the season is over", () => {
		beforeEach(() => {
			Seasons.DANGEROUS_setSeasonEndedOverride(true);
		});

		afterEach(() => {
			Seasons.DANGEROUS_setSeasonEndedOverride(false);
		});

		test("hides a roster with players short on SendouQ sets", async () => {
			await playTournamentsWith(notEnoughSetsRoster(), { mu: 100 });

			expect(await placements()).toEqual([
				[userIdsToIdentifier(topRoster()), 1],
				[userIdsToIdentifier(beatenRoster()), 2],
			]);
		});

		test("hides a skipped roster with players short on SendouQ sets", async () => {
			await playTournamentsWith(notEnoughSetsRoster(), { mu: 100 });
			await skipTeam(notEnoughSetsRoster());

			expect(await placements()).toEqual([
				[userIdsToIdentifier(topRoster()), 1],
				[userIdsToIdentifier(beatenRoster()), 2],
			]);
		});

		test("keeps a skipped team with enough SendouQ sets in its spot without a placement", async () => {
			await skipTeam(topRoster());

			expect(await placements()).toEqual([
				[userIdsToIdentifier(topRoster()), null],
				[userIdsToIdentifier(sharedPlayersRoster()), 1],
				[userIdsToIdentifier(beatenRoster()), 2],
			]);
		});

		test("keeps a roster with players short on SendouQ sets on the all rosters leaderboard", async () => {
			await playTournamentsWith(notEnoughSetsRoster(), { mu: 100 });

			expect(await allRostersPlacements()).toEqual([
				[userIdsToIdentifier(notEnoughSetsRoster()), 1, false],
				[userIdsToIdentifier(topRoster()), 2, false],
				[userIdsToIdentifier(sharedPlayersRoster()), 3, false],
				[userIdsToIdentifier(beatenRoster()), 4, false],
			]);
		});
	});
});

describe("LeaderboardRepository.findUserSPLeaderboard", () => {
	test("leaves out placeholder players until claimed", async () => {
		const user = await UserFactory.create();
		const placeholder = await UserFactory.createPlaceholder();
		for (const userId of [user.id, placeholder.id]) {
			await SkillFactory.create(
				{ userId, season: SEASON },
				{ matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD },
			);
		}

		const leaderboard =
			await LeaderboardRepository.findUserSPLeaderboard(SEASON);

		expect(leaderboard.map((entry) => entry.id)).toEqual([user.id]);
	});

	test("leaves out a player one match short of qualifying, however high their rating", async () => {
		const qualified = await UserFactory.create();
		const oneMatchShort = await UserFactory.create();
		await SkillFactory.create(
			{ userId: qualified.id, season: SEASON, mu: 20 },
			{ matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD },
		);
		await SkillFactory.create(
			{ userId: oneMatchShort.id, season: SEASON, mu: 40 },
			{ matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD - 1 },
		);

		const leaderboard =
			await LeaderboardRepository.findUserSPLeaderboard(SEASON);

		expect(leaderboard.map((entry) => entry.id)).toEqual([qualified.id]);
	});
});
