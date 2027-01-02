import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as CalendarEventResultFactory from "~/db/seed/factories/CalendarEventResultFactory";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { timeAgo, timeFromNow } from "~/utils/dates";
import { withUserId } from "~/utils/Test";
import * as UserRepository from "./UserRepository.server";

describe("UserRepository", () => {
	test("created user has createdAt field", async () => {
		await UserRepository.upsert({
			discordId: "1",
			defaultName: "TestUser",
		});

		const user = await UserRepository.findModInfoById(1);

		expect(user).toBeDefined();
		expect(user?.createdAt).toBeDefined();
	});

	test("updates user name when upserting", async () => {
		const { id } = await UserRepository.upsert({
			discordId: "1",
			defaultName: "TestUser",
		});

		const user = await UserRepository.findLayoutDataById(id);

		expect(user?.username).toBe("TestUser");

		await UserRepository.upsert({
			discordId: "1",
			defaultName: "UpdatedUser",
		});

		const updatedUser = await UserRepository.findLayoutDataById(id);
		expect(updatedUser?.username).toBe("UpdatedUser");
	});

	test("updating a user doesn't change the createdAt field", async () => {
		await UserRepository.upsert({
			discordId: "1",
			defaultName: "TestUser",
		});

		const user = await UserRepository.findModInfoById(1);
		const createdAt = user?.createdAt;

		await UserRepository.upsert({
			discordId: "1",
			defaultName: "UpdatedUser",
		});

		const updatedUser = await UserRepository.findModInfoById(1);
		expect(updatedUser?.createdAt).toEqual(createdAt);
	});

	test("new user gets joinOrder of 1", async () => {
		const { id } = await UserRepository.upsert({
			discordId: "1",
			defaultName: "TestUser",
		});

		const result = await UserRepository.findJoinOrderByUserId(id);

		expect(result?.joinOrder).toBe(1);
	});

	test("joinOrder increments for each new user and does not change on update", async () => {
		const { id: firstId } = await UserRepository.upsert({
			discordId: "1",
			defaultName: "FirstUser",
		});

		const { id: secondId } = await UserRepository.upsert({
			discordId: "2",
			defaultName: "SecondUser",
		});

		expect(
			(await UserRepository.findJoinOrderByUserId(firstId))?.joinOrder,
		).toBe(1);
		expect(
			(await UserRepository.findJoinOrderByUserId(secondId))?.joinOrder,
		).toBe(2);

		await UserRepository.upsert({
			discordId: "1",
			defaultName: "UpdatedFirstUser",
		});

		expect(
			(await UserRepository.findJoinOrderByUserId(firstId))?.joinOrder,
		).toBe(1);
	});

	describe("findResultsByUserId filters", () => {
		const startTimeOf = (year: number) =>
			Temporal.Instant.from(`${year}-06-01T00:00:00Z`);

		const seedResults = async () => {
			const user = await UserFactory.create();
			const mate = await UserFactory.create();
			const [firstOpponent, secondOpponent] = await UserFactory.createMany(2);

			const wonEvent = await CalendarEventFactory.create({
				name: "Gamma Open",
				authorId: user.id,
				startTimes: [startTimeOf(2024)],
			});
			await CalendarEventResultFactory.create({
				eventId: wonEvent.id,
				participantCount: 8,
				results: [
					{
						teamName: "Team Gamma",
						placement: 1,
						players: [
							{ userId: user.id, name: null },
							{ userId: mate.id, name: null },
						],
					},
				],
			});

			const lostEvent = await CalendarEventFactory.create({
				name: "Delta Open",
				authorId: user.id,
				startTimes: [startTimeOf(2022)],
			});
			await CalendarEventResultFactory.create({
				eventId: lostEvent.id,
				participantCount: 50,
				results: [
					{
						teamName: "Team Delta",
						placement: 5,
						players: [
							{ userId: user.id, name: null },
							{ userId: firstOpponent.id, name: null },
						],
					},
				],
			});

			await TournamentFactory.createPlayed(
				{
					name: "Alpha Invitational",
					authorId: user.id,
					startTimes: [startTimeOf(2023)],
					minMembersPerTeam: 1,
				},
				{
					teamRosters: [[user.id], [secondOpponent.id]],
					playedOut: "all",
					tier: 1,
				},
			);

			return { userId: user.id, mateUserId: mate.id };
		};

		const filteredResults = async (
			userId: number,
			filters: Parameters<typeof UserRepository.countResultsByUserId>[1],
		) => {
			const [results, count] = await Promise.all([
				UserRepository.findResultsByUserId(userId, filters),
				UserRepository.countResultsByUserId(userId, filters),
			]);

			expect(count).toBe(results.length);

			return results;
		};

		test("returns every result without filters", async () => {
			const { userId } = await seedResults();

			const results = await filteredResults(userId, {});

			expect(results).toHaveLength(3);
		});

		test("filters by result source", async () => {
			const { userId } = await seedResults();

			const tournaments = await filteredResults(userId, { source: "SENDOU" });
			const reported = await filteredResults(userId, { source: "EXTERNAL" });

			expect(tournaments).toHaveLength(1);
			expect(tournaments[0].eventName).toBe("Alpha Invitational");
			expect(reported.map((result) => result.eventName).sort()).toEqual([
				"Delta Open",
				"Gamma Open",
			]);
		});

		test("filters by tier, excluding results without one", async () => {
			const { userId } = await seedResults();

			const bestTiers = await filteredResults(userId, {
				minTier: 1,
				maxTier: 3,
			});
			const worstTiers = await filteredResults(userId, {
				minTier: 8,
				maxTier: 9,
			});

			expect(bestTiers).toHaveLength(1);
			expect(bestTiers[0].eventName).toBe("Alpha Invitational");
			expect(worstTiers).toHaveLength(0);
		});

		test("filters by placement", async () => {
			const { userId } = await seedResults();

			const wins = await filteredResults(userId, { maxPlacement: 1 });

			expect(wins.every((result) => result.placement === 1)).toBe(true);
			expect(wins.map((result) => result.eventName)).toContain("Gamma Open");
			expect(wins.map((result) => result.eventName)).not.toContain(
				"Delta Open",
			);
		});

		test("filters by year range", async () => {
			const { userId } = await seedResults();

			const results = await filteredResults(userId, {
				fromYear: 2023,
				toYear: 2024,
			});

			expect(results.map((result) => result.eventName).sort()).toEqual([
				"Alpha Invitational",
				"Gamma Open",
			]);
		});

		test("filters by teammate", async () => {
			const { userId, mateUserId } = await seedResults();

			const results = await filteredResults(userId, { mateUserId });

			expect(results).toHaveLength(1);
			expect(results[0].eventName).toBe("Gamma Open");
		});

		test("filters by team name", async () => {
			const { userId } = await seedResults();

			const results = await filteredResults(userId, { teamName: "delta" });

			expect(results).toHaveLength(1);
			expect(results[0].eventName).toBe("Delta Open");
		});

		test("filters by minimum participant count", async () => {
			const { userId } = await seedResults();

			const results = await filteredResults(userId, {
				minParticipantCount: 16,
			});

			expect(results).toHaveLength(1);
			expect(results[0].eventName).toBe("Delta Open");
		});

		test("filters by tournament name", async () => {
			const { userId } = await seedResults();

			const results = await filteredResults(userId, {
				tournamentName: "alpha",
			});

			expect(results).toHaveLength(1);
			expect(results[0].eventName).toBe("Alpha Invitational");
		});

		test.each([
			{ filters: { tournamentName: "кубок" }, why: "tournament name" },
			{ filters: { teamName: "équipe" }, why: "team name" },
		])(
			"filters by $why ignoring case of non-ASCII letters",
			async ({ filters }) => {
				const user = await UserFactory.create();
				const event = await CalendarEventFactory.create({
					name: "Кубок Open",
					authorId: user.id,
					startTimes: [startTimeOf(2024)],
				});
				await CalendarEventResultFactory.create({
					eventId: event.id,
					participantCount: 8,
					results: [
						{
							teamName: "Équipe Kubok",
							placement: 1,
							players: [{ userId: user.id, name: null }],
						},
					],
				});

				const results = await filteredResults(user.id, filters);

				expect(results.map((result) => result.eventName)).toEqual([
					"Кубок Open",
				]);
			},
		);

		describe("of a tournament with many divisions", () => {
			const TOP_DIVISION_TIER = 2;
			const LOW_DIVISION_TIER = 7;

			const seedDivisionedResults = async () => {
				const [topUser, lowUser, topMate, lowMate] =
					await UserFactory.createMany(4);

				const { id: tournamentId } = await TournamentFactory.create(
					{
						name: "Divisioned Open",
						authorId: topUser.id,
						minMembersPerTeam: 1,
						bracketProgression: [
							{
								name: "Top Division",
								type: "single_elimination",
								requiresCheckIn: false,
								settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
							},
							{
								name: "Low Division",
								type: "single_elimination",
								requiresCheckIn: false,
								settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
							},
						],
					},
					{},
				);

				const teams: Awaited<
					ReturnType<typeof TournamentTeamFactory.create>
				>[] = [];
				for (const user of [topUser, topMate, lowUser, lowMate]) {
					teams.push(
						await TournamentTeamFactory.create(
							{ tournamentId, memberUserIds: [user.id] },
							{ isCheckedIn: true },
						),
					);
				}
				await TournamentTeamRepository.updateStartingBrackets(
					teams.map((team, idx) => ({
						tournamentTeamId: team.id,
						startingBracketIdx: idx < 2 ? 0 : 1,
					})),
				);

				await TournamentFactory.playOut(tournamentId, "all");

				await TournamentRepository.upsertDivisionTier({
					tournamentId,
					bracketIdx: 0,
					tier: TOP_DIVISION_TIER,
				});
				await TournamentRepository.upsertDivisionTier({
					tournamentId,
					bracketIdx: 1,
					tier: LOW_DIVISION_TIER,
				});

				return { topUserId: topUser.id, lowUserId: lowUser.id };
			};

			test("reports the tier of the division the result is from", async () => {
				const { topUserId, lowUserId } = await seedDivisionedResults();

				const [topResult] = await filteredResults(topUserId, {});
				const [lowResult] = await filteredResults(lowUserId, {});

				expect(topResult.tier).toBe(TOP_DIVISION_TIER);
				expect(lowResult.tier).toBe(LOW_DIVISION_TIER);
			});

			test("filters by the tier of the division the result is from", async () => {
				const { topUserId, lowUserId } = await seedDivisionedResults();

				const topRange = { minTier: 1, maxTier: 3 } as const;

				expect(await filteredResults(topUserId, topRange)).toHaveLength(1);
				expect(await filteredResults(lowUserId, topRange)).toHaveLength(0);
			});
		});
	});

	describe("userRoles", () => {
		test("returns empty array for basic user", async () => {
			await UserFactory.createAdmin();

			const recentDiscordId = UserFactory.discordIdCreatedAt(
				Temporal.Now.instant(),
				1,
			);
			const { id } = await UserFactory.create({
				discordId: recentDiscordId,
			});

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toEqual([]);
		});

		test("returns ADMIN and STAFF roles for admin user", async () => {
			const { id } = await UserFactory.createAdmin();

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("ADMIN");
			expect(user?.roles).toContain("STAFF");
		});

		test("returns MINOR_SUPPORT role for patron tier 1", async () => {
			const { id } = await UserFactory.create(null, { patronTier: 1 });

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("MINOR_SUPPORT");
			expect(user?.roles).not.toContain("SUPPORTER");
		});

		test("returns SUPPORTER, MINOR_SUPPORT, TOURNAMENT_ADDER, CALENDAR_EVENT_ADDER, and API_ACCESSER roles for patron tier 2", async () => {
			const { id } = await UserFactory.create(null, { patronTier: 2 });

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("SUPPORTER");
			expect(user?.roles).toContain("MINOR_SUPPORT");
			expect(user?.roles).toContain("TOURNAMENT_ADDER");
			expect(user?.roles).toContain("CALENDAR_EVENT_ADDER");
			expect(user?.roles).toContain("API_ACCESSER");
		});

		test("returns PLUS_SERVER_MEMBER role for plus tier user", async () => {
			const { id } = await UserFactory.create(null, { plusTier: 1 });

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("PLUS_SERVER_MEMBER");
		});

		test("returns ARTIST role for artist user", async () => {
			const { id } = await UserFactory.create(null, { roles: ["ARTIST"] });

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("ARTIST");
		});

		test("returns VIDEO_ADDER role for video adder user", async () => {
			const { id } = await UserFactory.create(null, { roles: ["VIDEO_ADDER"] });

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("VIDEO_ADDER");
		});

		test("returns TOURNAMENT_ADDER and API_ACCESSER roles for tournament organizer", async () => {
			const { id } = await UserFactory.create(
				{},
				{ roles: ["TOURNAMENT_ORGANIZER"] },
			);

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("TOURNAMENT_ADDER");
			expect(user?.roles).toContain("API_ACCESSER");
		});

		test("returns API_ACCESSER role for api accesser user", async () => {
			const { id } = await UserFactory.create(null, {
				roles: ["API_ACCESSER"],
			});

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("API_ACCESSER");
		});

		test("returns CALENDAR_EVENT_ADDER role for aged discord account", async () => {
			const agedDiscordId = "79237403620945921";
			const { id } = await UserFactory.create({ discordId: agedDiscordId });

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("CALENDAR_EVENT_ADDER");
		});

		test("does not return CALENDAR_EVENT_ADDER role for new discord account", async () => {
			const recentDiscordId = UserFactory.discordIdCreatedAt(
				Temporal.Now.instant(),
				1,
			);

			const { id } = await UserFactory.create({
				discordId: recentDiscordId,
			});

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).not.toContain("CALENDAR_EVENT_ADDER");
		});

		test("returns multiple roles for user with multiple privileges", async () => {
			const { id } = await UserFactory.create(
				{},
				{
					patronTier: 2,
					plusTier: 2,
					roles: ["ARTIST", "VIDEO_ADDER"],
				},
			);

			const user = await UserRepository.findLeanById(id);

			expect(user?.roles).toContain("SUPPORTER");
			expect(user?.roles).toContain("MINOR_SUPPORT");
			expect(user?.roles).toContain("PLUS_SERVER_MEMBER");
			expect(user?.roles).toContain("ARTIST");
			expect(user?.roles).toContain("VIDEO_ADDER");
			expect(user?.roles).toContain("TOURNAMENT_ADDER");
			expect(user?.roles).toContain("CALENDAR_EVENT_ADDER");
			expect(user?.roles).toContain("API_ACCESSER");
		});
	});

	describe("placeholder players", () => {
		test("UserRepository.search leaves them out", async () => {
			await UserFactory.createPlaceholder({ name: "Placeholderina" });
			const user = await UserFactory.create({ defaultName: "Placeholderino" });

			const results = await UserRepository.search({
				query: "Placeholder",
				limit: 10,
			});

			expect(results.map((result) => result.id)).toEqual([user.id]);
		});

		test("UserRepository.searchExact leaves them out", async () => {
			const placeholder = await UserFactory.createPlaceholder();

			expect(await UserRepository.searchExact({ id: placeholder.id })).toEqual(
				[],
			);
		});

		test("UserRepository.findLeanById leaves them out so they can't log in", async () => {
			const placeholder = await UserFactory.createPlaceholder();

			expect(await UserRepository.findLeanById(placeholder.id)).toBeUndefined();
		});

		test("UserRepository.filterOutPlaceholders keeps only real users", async () => {
			const placeholder = await UserFactory.createPlaceholder();
			const user = await UserFactory.create();

			expect(
				await UserRepository.filterOutPlaceholders([placeholder.id, user.id]),
			).toEqual([user.id]);
		});
	});

	describe("UserRepository.findLayoutDataById", () => {
		test.each([
			{ viewer: "the owner", viewerOf: (ownerId: number) => ownerId, count: 2 },
			{
				viewer: "another user",
				viewerOf: (ownerId: number) => ownerId + 1,
				count: 1,
			},
			{ viewer: "a logged out viewer", viewerOf: () => undefined, count: 1 },
		])(
			"counts $count of a public and a private build for $viewer",
			async ({ viewerOf, count }) => {
				const owner = await UserFactory.create();
				await BuildFactory.create({ ownerId: owner.id });
				await BuildFactory.create({ ownerId: owner.id, isPrivate: 1 });

				const user = await UserRepository.findLayoutDataById(
					owner.id,
					viewerOf(owner.id),
				);

				expect(user?.buildsCount).toBe(count);
			},
		);
	});

	describe("UserRepository.findStoredWidgetsByUserId", () => {
		const sixMainWidgets: Parameters<typeof UserFactory.create>[1] = {
			widgets: [
				{ id: "weapon-pool", settings: { weaponPool: [] } },
				{
					id: "trophies-owned",
					settings: { favoriteTrophyIds: [], hiddenTrophyIds: [] },
				},
				{ id: "badges-owned", settings: { favoriteBadgeIds: [] } },
				{ id: "badges-authored" },
				{ id: "badges-managed" },
				{ id: "builds" },
			],
		};

		test("returns all the widgets of a supporter", async () => {
			const { id } = await UserFactory.create(null, {
				...sixMainWidgets,
				patronTier: 2,
			});

			const widgets = await UserRepository.findStoredWidgetsByUserId(id);

			expect(widgets).toHaveLength(6);
		});

		test("truncates the widgets over the limit of a non supporter", async () => {
			const { id } = await UserFactory.create(null, sixMainWidgets);

			const widgets = await UserRepository.findStoredWidgetsByUserId(id);

			expect(widgets.map((widget) => widget.id)).toEqual([
				"weapon-pool",
				"trophies-owned",
				"badges-owned",
				"badges-authored",
			]);
		});

		test("gives back the time of a countdown, stored as an ISO string", async () => {
			const date = Temporal.Instant.from("2027-01-01T12:00:00Z");
			const { id } = await UserFactory.create(null, {
				widgets: [{ id: "countdown", settings: { title: "Party", date } }],
			});

			expect(await UserRepository.findStoredWidgetsByUserId(id)).toEqual([
				{ id: "countdown", settings: { title: "Party", date } },
			]);

			const stored = await db
				.selectFrom("UserWidget")
				.select("widget")
				.where("userId", "=", id)
				.executeTakeFirstOrThrow();
			expect(stored.widget).toEqual({
				id: "countdown",
				settings: { title: "Party", date: "2027-01-01T12:00:00.000Z" },
			});
		});
	});

	describe("UserRepository.findWidgetsByUserId", () => {
		test("tells which widgets have settings without exposing them", async () => {
			const { id } = await UserFactory.create(null, {
				widgets: [
					{
						id: "trophies-owned",
						settings: { favoriteTrophyIds: [], hiddenTrophyIds: [1] },
					},
					{ id: "join-date" },
				],
			});

			const widgets = await UserRepository.findWidgetsByUserId(id);

			expect(widgets).toEqual([
				{
					id: "trophies-owned",
					data: [],
					hasSettings: true,
					slot: "main",
				},
				{
					id: "join-date",
					data: expect.anything(),
					hasSettings: false,
					slot: "side",
				},
			]);
		});
	});

	describe("UserRepository.findAllPatronsForFooter", () => {
		const patrons = UserFactory.pool();

		beforeEach(async () => {
			await patrons.create(15, null, { patronTier: 1 });
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		test("returns the same order twice on the same UTC day", async () => {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime("2026-08-29T01:00:00Z");

			const first = await UserRepository.findAllPatronsForFooter();

			vi.setSystemTime("2026-08-29T23:00:00Z");

			const second = await UserRepository.findAllPatronsForFooter();

			expect(ids(first)).toEqual(ids(second));
		});

		test("shuffles into a new order when the UTC day changes", async () => {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime("2026-08-29T23:00:00Z");

			const today = await UserRepository.findAllPatronsForFooter();

			vi.setSystemTime("2026-08-30T01:00:00Z");

			const tomorrow = await UserRepository.findAllPatronsForFooter();

			expect(ids(today)).not.toEqual(ids(tomorrow));
			expect(ids(today).sort((a, b) => a - b)).toEqual(
				ids(tomorrow).sort((a, b) => a - b),
			);
		});
	});
	describe("UserRepository.updateOwnProfile", () => {
		const OLD_IN_GAME_NAME = "Old#1234";
		const NEW_IN_GAME_NAME = "New#1234";

		const users = UserFactory.pool();
		const playerId = () => users.id(1);
		const teammateId = () => users.id(2);
		const organizerId = () => users.id(3);

		beforeEach(async () => {
			await users.create(3, { profile: { inGameName: OLD_IN_GAME_NAME } });
		});

		const registerTo = async ({
			startsAt,
			requireInGameNames = true,
		}: {
			startsAt: Temporal.Instant;
			requireInGameNames?: boolean;
		}) => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
				startTimes: [startsAt],
				requireInGameNames,
			});
			await TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: [teammateId(), playerId()],
			});

			return tournament.id;
		};

		const updateInGameName = (inGameName: string | null) =>
			withUserId(playerId(), () =>
				UserRepository.updateOwnProfile({ inGameName }),
			);

		test("updates the in-game name of tournaments whose registration is still open", async () => {
			const upcomingTournamentId = await registerTo({
				startsAt: timeFromNow({ days: 1 }),
			});
			const startedTournamentId = await registerTo({
				startsAt: timeAgo({ days: 1 }),
			});

			const { inGameNameUpdatedTournamentIds } =
				await updateInGameName(NEW_IN_GAME_NAME);

			expect(inGameNameUpdatedTournamentIds).toEqual([upcomingTournamentId]);
			expect(
				await memberInGameName({
					tournamentId: upcomingTournamentId,
					userId: playerId(),
				}),
			).toBe(NEW_IN_GAME_NAME);
			expect(
				await memberInGameName({
					tournamentId: startedTournamentId,
					userId: playerId(),
				}),
			).toBe(OLD_IN_GAME_NAME);
		});

		test("leaves the teammates' in-game names as they were", async () => {
			const tournamentId = await registerTo({
				startsAt: timeFromNow({ days: 1 }),
			});

			await updateInGameName(NEW_IN_GAME_NAME);

			expect(
				await memberInGameName({ tournamentId, userId: teammateId() }),
			).toBe(OLD_IN_GAME_NAME);
		});

		test("sets no in-game name in a tournament not requiring one", async () => {
			const tournamentId = await registerTo({
				startsAt: timeFromNow({ days: 1 }),
				requireInGameNames: false,
			});

			await updateInGameName(NEW_IN_GAME_NAME);

			expect(
				await memberInGameName({ tournamentId, userId: playerId() }),
			).toBeNull();
		});

		test("touches no tournament when the in-game name is removed", async () => {
			const tournamentId = await registerTo({
				startsAt: timeFromNow({ days: 1 }),
			});

			const { inGameNameUpdatedTournamentIds } = await updateInGameName(null);

			expect(inGameNameUpdatedTournamentIds).toEqual([]);
			expect(await memberInGameName({ tournamentId, userId: playerId() })).toBe(
				OLD_IN_GAME_NAME,
			);
		});

		const saveOpenCommissionsADayLater = async () => {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(timeFromNow({ days: 1 }).epochMilliseconds);
			const savedAt = Temporal.Now.instant().round({
				smallestUnit: "second",
				roundingMode: "floor",
			});
			await withUserId(playerId(), () =>
				UserRepository.updateOwnProfile({ commissionsOpen: 1 }),
			);
			vi.useRealTimers();

			return savedAt;
		};

		test("keeps the time commissions opened when a save leaves them open", async () => {
			await UserFactory.updateProfile(playerId(), { commissionsOpen: 1 });
			const openedAt = (
				await UserRepository.findCommissionsByUserId(playerId())
			)?.commissionsOpenedAt;

			await saveOpenCommissionsADayLater();

			expect(
				(await UserRepository.findCommissionsByUserId(playerId()))
					?.commissionsOpenedAt,
			).toEqual(openedAt);
		});

		test("starts the commissions timer when they are opened", async () => {
			await UserFactory.updateProfile(playerId(), { commissionsOpen: 0 });

			const savedAt = await saveOpenCommissionsADayLater();

			expect(
				(await UserRepository.findCommissionsByUserId(playerId()))
					?.commissionsOpenedAt,
			).toEqual(savedAt);
		});
	});

	describe("avatar", () => {
		const users = UserFactory.pool();
		const userId = () => users.id(1);

		beforeEach(async () => {
			await users.create(1, { discordAvatar: "hash" });
		});

		test("resolves to the synced avatar when the user has no custom one", async () => {
			const user = await UserRepository.findLeanById(userId());

			expect(user?.avatar).toBe(`avatar-${userId()}-hash.webp`);
		});

		test("resolves to the custom avatar over the synced one", async () => {
			const image = await ImageFactory.create(
				{ submitterUserId: userId(), url: "custom.webp" },
				{ isValidated: true },
			);
			await UserFactory.updateProfile(userId(), {
				customAvatarImgId: image.id,
			});

			const user = await UserRepository.findLeanById(userId());

			expect(user?.avatar).toBe("custom.webp");
		});
	});

	describe("UserRepository.replaceSyncedAvatar", () => {
		const users = UserFactory.pool();
		const userId = () => users.id(1);

		beforeEach(async () => {
			await users.create(1, { discordAvatar: "old" });
		});

		test("returns the previous file name and deletes its image row", async () => {
			const { syncedAvatarImgId: previousImgId } = await db
				.selectFrom("User")
				.select("syncedAvatarImgId")
				.where("id", "=", userId())
				.executeTakeFirstOrThrow();

			const previousFileName = await UserRepository.replaceSyncedAvatar({
				userId: userId(),
				discordAvatar: "new",
				fileName: `avatar-${userId()}-new.webp`,
			});

			expect(previousFileName).toBe(`avatar-${userId()}-old.webp`);
			expect(await ImageRepository.findById(previousImgId!)).toBeUndefined();
		});
	});

	describe("UserRepository.updatePatronData", () => {
		const STARTED_AT = Temporal.Instant.from("2026-01-01T00:00:00Z");

		afterEach(() => {
			vi.useRealTimers();
		});

		test("sets the patron data of the listed users", async () => {
			const { id } = await UserFactory.create({ discordId: "100" });

			await UserRepository.updatePatronData([
				{ discordId: "100", patronTier: 2, patronStartedAt: STARTED_AT },
			]);

			expect(await patronData(id)).toEqual({
				patronTier: 2,
				patronStartedAt: STARTED_AT,
				patronExpiresAt: null,
			});
		});

		test("clears the patron data of a patron no longer listed", async () => {
			const { id: stillPatronId } = await UserFactory.create({
				discordId: "100",
			});
			const { id: formerPatronId } = await UserFactory.create({
				discordId: "200",
			});

			await UserRepository.updatePatronData([
				{ discordId: "100", patronTier: 2, patronStartedAt: STARTED_AT },
				{ discordId: "200", patronTier: 1, patronStartedAt: STARTED_AT },
			]);
			await UserRepository.updatePatronData([
				{ discordId: "100", patronTier: 3, patronStartedAt: STARTED_AT },
			]);

			expect((await patronData(stillPatronId)).patronTier).toBe(3);
			expect(await patronData(formerPatronId)).toEqual({
				patronTier: null,
				patronStartedAt: null,
				patronExpiresAt: null,
			});
		});

		test("keeps a granted patronage that has not expired", async () => {
			const { id } = await UserFactory.create(null, { patronTier: 2 });

			await UserRepository.updatePatronData([]);

			expect((await patronData(id)).patronTier).toBe(2);
		});

		test("clears a granted patronage that has expired", async () => {
			const { id } = await UserFactory.create(null, { patronTier: 2 });

			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(timeFromNow({ days: 400 }).epochMilliseconds);

			await UserRepository.updatePatronData([]);

			expect((await patronData(id)).patronTier).toBeNull();
		});

		test("replaces a granted patronage of a listed user", async () => {
			const { id } = await UserFactory.create(
				{ discordId: "100" },
				{ patronTier: 2 },
			);

			await UserRepository.updatePatronData([
				{ discordId: "100", patronTier: 1, patronStartedAt: STARTED_AT },
			]);

			expect(await patronData(id)).toEqual({
				patronTier: 1,
				patronStartedAt: STARTED_AT,
				patronExpiresAt: null,
			});
		});
	});

	describe("UserRepository.search", () => {
		beforeEach(async () => {
			for (const defaultName of [
				"Братислава",
				"Ángel_2",
				"Abc",
				"Xab",
				"ab",
				"A",
			]) {
				await UserFactory.create({ defaultName, profile: null });
			}
		});

		const searchUsernames = async (query: string) =>
			(await UserRepository.search({ query, limit: 10 })).map(
				(user) => user.username,
			);

		test.each([
			{ query: "братислава", expected: ["Братислава"], why: "indexed" },
			{ query: "ángel", expected: ["Ángel_2"], why: "accented capital" },
			{ query: "l_2", expected: ["Ángel_2"], why: "_ literal" },
			{ query: "l%2", expected: [], why: "% literal" },
			{ query: "GEL", expected: ["Ángel_2"], why: "3 characters, anywhere" },
			{
				query: "AB",
				expected: ["ab", "Abc"],
				why: "2 characters, exact first",
			},
			{ query: "бр", expected: ["Братислава"], why: "2 characters, non-ASCII" },
			{ query: "a", expected: ["A"], why: "1 character, whole names" },
			{ query: "_", expected: [], why: "1 character, _ literal" },
		])(
			"finds users by name ignoring case ($why)",
			async ({ query, expected }) => {
				expect(await searchUsernames(query)).toEqual(expected);
			},
		);

		test.each<{
			why: string;
			user: Parameters<typeof UserFactory.create>[0];
			query: string;
		}>([
			{
				why: "in-game name, 1 character",
				user: { profile: { inGameName: "Q" } },
				query: "q",
			},
			{
				why: "in-game name, 2 characters",
				user: { profile: { inGameName: "Qz#1234" } },
				query: "QZ",
			},
			{
				why: "Discord name, 1 character",
				user: { discordUniqueName: "q" },
				query: "Q",
			},
			{
				why: "Discord name, 2 characters",
				user: { discordUniqueName: "qz_ink" },
				query: "QZ",
			},
			{
				why: "custom URL, 1 character",
				user: { profile: { customUrl: "q" } },
				query: "Q",
			},
			{
				why: "custom URL, 2 characters",
				user: { profile: { customUrl: "qz" } },
				query: "QZ",
			},
			{
				why: "custom URL, 3 characters",
				user: { profile: { customUrl: "qzy" } },
				query: "QZY",
			},
		])("finds users by their other names ($why)", async ({ user, query }) => {
			await UserFactory.create({ defaultName: "Unrelated", ...user });

			expect(await searchUsernames(query)).toEqual(["Unrelated"]);
		});
	});

	describe("custom URL with capitals", () => {
		test("UserRepository.findPageUserByIdentifier finds the user", async () => {
			const user = await UserFactory.create({
				profile: { customUrl: "sendou" },
			});

			expect(
				(await UserRepository.findPageUserByIdentifier("Sendou"))?.id,
			).toBe(user.id);
		});

		test("UserRepository.searchExact finds the user", async () => {
			const user = await UserFactory.create({
				profile: { customUrl: "sendou" },
			});

			expect(
				(await UserRepository.searchExact({ customUrl: "SENDOU" })).map(
					(found) => found.id,
				),
			).toEqual([user.id]);
		});
	});
});

function patronData(userId: number) {
	return db
		.selectFrom("User")
		.select(["patronTier", "patronStartedAt", "patronExpiresAt"])
		.where("id", "=", userId)
		.executeTakeFirstOrThrow();
}

function ids(patrons: Array<{ id: number }>) {
	return patrons.map((patron) => patron.id);
}

async function memberInGameName({
	tournamentId,
	userId,
}: {
	tournamentId: number;
	userId: number;
}) {
	const member = await db
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.select("TournamentTeamMember.inGameName")
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.where("TournamentTeamMember.userId", "=", userId)
		.executeTakeFirstOrThrow();

	return member.inGameName;
}
