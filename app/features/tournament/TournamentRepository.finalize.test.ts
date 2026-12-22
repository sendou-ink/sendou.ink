import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as TrophyFactory from "~/db/seed/factories/TrophyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { userIdsToIdentifier } from "~/features/mmr/mmr-utils";
import type { TournamentSummary } from "../tournament-bracket/core/summarizer.server";
import * as TournamentRepository from "./TournamentRepository.server";
import * as TournamentTeamRepository from "./TournamentTeamRepository.server";

/** SQLite binds at most 32,766 parameters per statement and a `Skill` is inserted with nine. */
const SKILL_ROWS_PER_STATEMENT = Math.floor(32766 / 9);

/** Enough that they make up over {@link SKILL_ROWS_PER_STATEMENT} different teams. */
const USER_COUNT = 32;

const users = UserFactory.pool();

const createTournament = () =>
	TournamentFactory.create({ authorId: users.id(1) });

const emptySummary = (
	skills: TournamentSummary["skills"],
): TournamentSummary => ({
	skills,
	seedingSkills: [],
	tournamentResults: [],
	setResults: new Map(),
});

/** Puts a skill on record for season 0, the way the season's own tournaments did. */
const finalizePriorSeason = async (
	skill: TournamentSummary["skills"][number],
) => {
	const { id: tournamentId } = await createTournament();

	await TournamentRepository.finalize({
		tournamentId,
		season: 0,
		summary: emptySummary([skill]),
	});
};

/** A skill for each team the first user can form with three of the others. */
const skillOfEveryTeam = ([
	firstUserId,
	...userIds
]: number[]): TournamentSummary["skills"] =>
	userIds.flatMap((second, i) =>
		userIds.slice(i + 1).flatMap((third, j) =>
			userIds.slice(i + j + 2).map((fourth) => ({
				userId: null,
				identifier: userIdsToIdentifier([firstUserId, second, third, fourth]),
				mu: 25,
				sigma: 8.333,
				matchesCount: 1,
			})),
		),
	);

describe("TournamentRepository.finalize", () => {
	beforeEach(async () => {
		// the "1-2-3-4" team identifier the tests use needs users 1-4 to be real ones
		await users.create(USER_COUNT);
	});

	test("matchesCount on a new season's Skill row does not include prior seasons", async () => {
		await finalizePriorSeason({
			userId: users.id(1),
			identifier: null,
			mu: 25,
			sigma: 8.333,
			matchesCount: 100,
		});

		const { id: tournamentId } = await createTournament();

		await TournamentRepository.finalize({
			tournamentId,
			season: 1,
			summary: emptySummary([
				{
					userId: users.id(1),
					identifier: null,
					mu: 25,
					sigma: 8.333,
					matchesCount: 5,
				},
			]),
		});

		const inserted = await db
			.selectFrom("Skill")
			.select("matchesCount")
			.where("userId", "=", users.id(1))
			.where("season", "=", 1)
			.executeTakeFirstOrThrow();

		expect(inserted.matchesCount).toBe(5);
	});

	test("team matchesCount on a new season's Skill row does not include prior seasons", async () => {
		await finalizePriorSeason({
			userId: null,
			identifier: "1-2-3-4",
			mu: 25,
			sigma: 8.333,
			matchesCount: 100,
		});

		const { id: tournamentId } = await createTournament();

		await TournamentRepository.finalize({
			tournamentId,
			season: 1,
			summary: emptySummary([
				{
					userId: null,
					identifier: "1-2-3-4",
					mu: 25,
					sigma: 8.333,
					matchesCount: 5,
				},
			]),
		});

		const inserted = await db
			.selectFrom("Skill")
			.select("matchesCount")
			.where("identifier", "=", "1-2-3-4")
			.where("season", "=", 1)
			.executeTakeFirstOrThrow();

		expect(inserted.matchesCount).toBe(5);
	});

	test("finalizes and records placements when season is undefined (between-seasons tournament)", async () => {
		await finalizePriorSeason({
			userId: users.id(1),
			identifier: null,
			mu: 25,
			sigma: 8.333,
			matchesCount: 100,
		});

		const { id: tournamentId } = await createTournament();
		const { id: tournamentTeamId } = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: [users.id(1)],
		});

		await TournamentRepository.finalize({
			tournamentId,
			season: undefined,
			summary: {
				skills: [],
				seedingSkills: [],
				tournamentResults: [
					{
						userId: users.id(1),
						placement: 1,
						participantCount: 1,
						tournamentTeamId,
						div: null,
					},
				],
				setResults: new Map([[1, ["W"]]]),
			},
		});

		const tournament = await db
			.selectFrom("Tournament")
			.select("isFinalized")
			.where("id", "=", tournamentId)
			.executeTakeFirstOrThrow();
		const newSkills = await db
			.selectFrom("Skill")
			.select("id")
			.where("tournamentId", "=", tournamentId)
			.execute();
		const placement = await db
			.selectFrom("TournamentResult")
			.select("placement")
			.where("tournamentId", "=", tournamentId)
			.where("userId", "=", users.id(1))
			.executeTakeFirstOrThrow();

		expect(tournament.isFinalized).toBe(1);
		expect(newSkills).toHaveLength(0);
		expect(placement.placement).toBe(1);
	});

	test("matchesCount accumulates across tournaments within the same season", async () => {
		const { id: firstTournamentId } = await createTournament();
		await TournamentRepository.finalize({
			tournamentId: firstTournamentId,
			season: 1,
			summary: emptySummary([
				{
					userId: users.id(1),
					identifier: null,
					mu: 25,
					sigma: 8.333,
					matchesCount: 5,
				},
			]),
		});

		const { id: secondTournamentId } = await createTournament();
		await TournamentRepository.finalize({
			tournamentId: secondTournamentId,
			season: 1,
			summary: emptySummary([
				{
					userId: users.id(1),
					identifier: null,
					mu: 25,
					sigma: 8.333,
					matchesCount: 3,
				},
			]),
		});

		const second = await db
			.selectFrom("Skill")
			.select("matchesCount")
			.where("userId", "=", users.id(1))
			.where("tournamentId", "=", secondTournamentId)
			.executeTakeFirstOrThrow();

		expect(second.matchesCount).toBe(8);
	});

	test("team skill accumulates matchesCount within the season and links its members", async () => {
		const teamSkill = (
			matchesCount: number,
		): TournamentSummary["skills"][number] => ({
			userId: null,
			identifier: "1-2-3-4",
			mu: 25,
			sigma: 8.333,
			matchesCount,
		});
		const soloSkill: TournamentSummary["skills"][number] = {
			userId: users.id(5),
			identifier: null,
			mu: 25,
			sigma: 8.333,
			matchesCount: 2,
		};

		const { id: firstTournamentId } = await createTournament();
		await TournamentRepository.finalize({
			tournamentId: firstTournamentId,
			season: 1,
			summary: emptySummary([teamSkill(5)]),
		});

		const { id: secondTournamentId } = await createTournament();
		await TournamentRepository.finalize({
			tournamentId: secondTournamentId,
			season: 1,
			summary: emptySummary([soloSkill, teamSkill(3)]),
		});

		const second = await db
			.selectFrom("Skill")
			.select(["id", "matchesCount"])
			.where("identifier", "=", "1-2-3-4")
			.where("tournamentId", "=", secondTournamentId)
			.executeTakeFirstOrThrow();
		const members = await db
			.selectFrom("SkillTeamUser")
			.select("userId")
			.where("skillId", "=", second.id)
			.orderBy("userId", "asc")
			.execute();

		expect(second.matchesCount).toBe(8);
		expect(members.map((member) => member.userId)).toEqual([1, 2, 3, 4]);
	});

	test("a second finalize of the same tournament is a no-op", async () => {
		const { id: tournamentId } = await createTournament();
		const summary = emptySummary([
			{
				userId: users.id(1),
				identifier: null,
				mu: 25,
				sigma: 8.333,
				matchesCount: 5,
			},
		]);

		const first = await TournamentRepository.finalize({
			tournamentId,
			season: 1,
			summary,
		});
		const second = await TournamentRepository.finalize({
			tournamentId,
			season: 1,
			summary,
		});

		const skills = await db
			.selectFrom("Skill")
			.select("matchesCount")
			.where("tournamentId", "=", tournamentId)
			.execute();

		expect(first).toBe(true);
		expect(second).toBe(false);
		expect(skills).toEqual([{ matchesCount: 5 }]);
	});

	test("finalizes a tournament with more skills than fit in one insert statement", async () => {
		const { id: tournamentId } = await createTournament();
		const skills = skillOfEveryTeam(users.ids());

		expect(skills.length).toBeGreaterThan(SKILL_ROWS_PER_STATEMENT);

		await TournamentRepository.finalize({
			tournamentId,
			season: 1,
			summary: emptySummary(skills),
		});

		const inserted = await db
			.selectFrom("Skill")
			.select(({ fn }) => fn.countAll<number>().as("count"))
			.where("tournamentId", "=", tournamentId)
			.executeTakeFirstOrThrow();

		expect(inserted.count).toBe(skills.length);
	});

	describe("trophy of a tournament with many divisions", () => {
		const TOP_DIVISION_TIER = 2;
		const LOW_DIVISION_TIER = 7;

		const finalizeWithTrophyWonBy = async ({
			startingBracketIdx,
			divisionTiers = true,
		}: {
			startingBracketIdx: number;
			divisionTiers?: boolean;
		}) => {
			const { id: tournamentId } = await TournamentFactory.create(
				{ authorId: users.id(1) },
				{ tier: TOP_DIVISION_TIER },
			);
			const trophy = await TrophyFactory.create();
			const { id: tournamentTeamId } = await TournamentTeamFactory.create({
				tournamentId,
				memberUserIds: [users.id(1)],
			});

			await TournamentTeamRepository.updateStartingBrackets([
				{ tournamentTeamId, startingBracketIdx },
			]);
			if (divisionTiers) {
				await TournamentRepository.upsertDivisionTier({
					tournamentId,
					bracketIdx: 1,
					tier: LOW_DIVISION_TIER,
				});
			}

			await TournamentRepository.finalize({
				tournamentId,
				season: undefined,
				summary: {
					...emptySummary([]),
					tournamentResults: [
						{
							userId: users.id(1),
							placement: 1,
							participantCount: 1,
							tournamentTeamId,
							div: null,
						},
					],
					setResults: new Map([[users.id(1), ["W"]]]),
				},
				trophyReceiver: { trophyId: trophy.id, userIds: [users.id(1)] },
			});

			const owner = await db
				.selectFrom("TrophyOwner")
				.select("tier")
				.where("tournamentId", "=", tournamentId)
				.executeTakeFirstOrThrow();

			return owner.tier;
		};

		test("records the tier of the division it was won in", async () => {
			expect(await finalizeWithTrophyWonBy({ startingBracketIdx: 1 })).toBe(
				LOW_DIVISION_TIER,
			);
		});

		test("records the tournament's tier when the division has none", async () => {
			expect(
				await finalizeWithTrophyWonBy({
					startingBracketIdx: 1,
					divisionTiers: false,
				}),
			).toBe(TOP_DIVISION_TIER);
		});

		test("records each co-winner team's own division tier", async () => {
			const { id: tournamentId } = await TournamentFactory.create(
				{ authorId: users.id(1) },
				{ tier: TOP_DIVISION_TIER },
			);
			const trophy = await TrophyFactory.create();
			const topTeam = await TournamentTeamFactory.create({
				tournamentId,
				memberUserIds: [users.id(1)],
			});
			const lowTeam = await TournamentTeamFactory.create({
				tournamentId,
				memberUserIds: [users.id(2)],
			});
			await TournamentTeamRepository.updateStartingBrackets([
				{ tournamentTeamId: topTeam.id, startingBracketIdx: 0 },
				{ tournamentTeamId: lowTeam.id, startingBracketIdx: 1 },
			]);
			await TournamentRepository.upsertDivisionTier({
				tournamentId,
				bracketIdx: 1,
				tier: LOW_DIVISION_TIER,
			});

			const firstPlaceResult = (userId: number, tournamentTeamId: number) => ({
				userId,
				placement: 1,
				participantCount: 2,
				tournamentTeamId,
				div: null,
			});
			await TournamentRepository.finalize({
				tournamentId,
				season: undefined,
				summary: {
					...emptySummary([]),
					tournamentResults: [
						firstPlaceResult(users.id(1), topTeam.id),
						firstPlaceResult(users.id(2), lowTeam.id),
					],
					setResults: new Map([
						[users.id(1), ["W"]],
						[users.id(2), ["W"]],
					]),
				},
				trophyReceiver: {
					trophyId: trophy.id,
					userIds: [users.id(1), users.id(2)],
				},
			});

			const owners = await db
				.selectFrom("TrophyOwner")
				.select(["userId", "tier"])
				.where("tournamentId", "=", tournamentId)
				.orderBy("userId", "asc")
				.execute();

			expect(owners).toEqual([
				{ userId: users.id(1), tier: TOP_DIVISION_TIER },
				{ userId: users.id(2), tier: LOW_DIVISION_TIER },
			]);
		});
	});
});
