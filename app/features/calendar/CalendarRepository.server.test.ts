import { add, type Duration, sub } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import { Config } from "~/config";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as CalendarEventResultFactory from "~/db/seed/factories/CalendarEventResultFactory";
import * as CalendarEventVenueFactory from "~/db/seed/factories/CalendarEventVenueFactory";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as ResultHighlightFactory from "~/db/seed/factories/ResultHighlightFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { calendarEventPage, tournamentInfoPage } from "~/utils/urls";
import * as CalendarRepository from "./CalendarRepository.server";

const users = UserFactory.pool();

describe("findRecentTournamentsByOrganizerUserId", () => {
	/** As many events as the dropdown has spots, so nothing is filled in. */
	const SPOTS_SHOWN = 10;

	const organizerId = () => users.id(1);

	beforeEach(async () => {
		await users.create(1);
	});

	const daysAgo = (days: number) =>
		dateToDatabaseTimestamp(sub(new Date(), { days }));

	const seedOrganizationWithSeries = (seriesNames: string[]) =>
		TournamentOrganizationFactory.create(
			{ ownerId: organizerId() },
			{
				series: seriesNames.map((name) => ({
					name,
					description: null,
					showLeaderboard: false,
				})),
			},
		);

	const seedTournament = ({
		name,
		startedDaysAgo,
		organizationId = null,
	}: {
		name: string;
		startedDaysAgo: number;
		organizationId?: number | null;
	}) =>
		TournamentFactory.create({
			authorId: organizerId(),
			organizationId,
			name,
			startTimes: [daysAgo(startedDaysAgo)],
		});

	/** Events of no series, newest first, starting from the given day. */
	const seedStandaloneTournaments = async ({
		count,
		organizationId,
		oldestStartedDaysAgo,
	}: {
		count: number;
		organizationId: number;
		oldestStartedDaysAgo: number;
	}) => {
		for (let index = 0; index < count; index++) {
			await seedTournament({
				name: `In The Zone ${index}`,
				startedDaysAgo: oldestStartedDaysAgo - index,
				organizationId,
			});
		}
	};

	const recentTournamentNames = async () => {
		const tournaments =
			await CalendarRepository.findRecentTournamentsByOrganizerUserId(
				organizerId(),
			);

		return tournaments.map((tournament) => tournament.name);
	};

	test("drops the older edition of a series when there are more events than spots", async () => {
		const org = await seedOrganizationWithSeries(["Low Ink"]);

		await seedTournament({
			name: "Low Ink February",
			startedDaysAgo: 1,
			organizationId: org.id,
		});
		await seedTournament({
			name: "Low Ink January",
			startedDaysAgo: 2,
			organizationId: org.id,
		});
		await seedStandaloneTournaments({
			count: SPOTS_SHOWN - 1,
			organizationId: org.id,
			oldestStartedDaysAgo: 11,
		});

		const names = await recentTournamentNames();

		expect(names).toHaveLength(SPOTS_SHOWN);
		expect(names).toContain("Low Ink February");
		expect(names).not.toContain("Low Ink January");
	});

	test("keeps the latest edition of an older series over the older edition of a newer one", async () => {
		const org = await seedOrganizationWithSeries(["Low Ink", "Paddling Pool"]);

		await seedTournament({
			name: "Low Ink February",
			startedDaysAgo: 1,
			organizationId: org.id,
		});
		await seedTournament({
			name: "Low Ink January",
			startedDaysAgo: 2,
			organizationId: org.id,
		});
		await seedStandaloneTournaments({
			count: SPOTS_SHOWN - 2,
			organizationId: org.id,
			oldestStartedDaysAgo: 11,
		});
		await seedTournament({
			name: "Paddling Pool October",
			startedDaysAgo: 100,
			organizationId: org.id,
		});

		const names = await recentTournamentNames();

		expect(names).toContain("Paddling Pool October");
		expect(names).not.toContain("Low Ink January");
	});

	test("keeps the latest edition of a series whose name contains another series' name", async () => {
		const org = await seedOrganizationWithSeries(["Teacup", "Teacup Specials"]);

		await seedTournament({
			name: "Teacup #48",
			startedDaysAgo: 1,
			organizationId: org.id,
		});
		await seedTournament({
			name: "Teacup Specials #3",
			startedDaysAgo: 2,
			organizationId: org.id,
		});
		await seedStandaloneTournaments({
			count: SPOTS_SHOWN,
			organizationId: org.id,
			oldestStartedDaysAgo: 12,
		});

		const names = await recentTournamentNames();

		expect(names).toContain("Teacup #48");
		expect(names).toContain("Teacup Specials #3");
	});

	test("fills the remaining spots with older editions of a series", async () => {
		const org = await seedOrganizationWithSeries(["Low Ink"]);

		await seedTournament({
			name: "Low Ink January",
			startedDaysAgo: 2,
			organizationId: org.id,
		});
		await seedTournament({
			name: "Low Ink February",
			startedDaysAgo: 1,
			organizationId: org.id,
		});

		expect(await recentTournamentNames()).toEqual([
			"Low Ink February",
			"Low Ink January",
		]);
	});

	test("keeps every event of an organization whose names match no series", async () => {
		const org = await seedOrganizationWithSeries(["Low Ink"]);

		await seedStandaloneTournaments({
			count: SPOTS_SHOWN + 1,
			organizationId: org.id,
			oldestStartedDaysAgo: 11,
		});

		expect(await recentTournamentNames()).toHaveLength(SPOTS_SHOWN);
	});

	test("excludes events that started over a year ago", async () => {
		const org = await seedOrganizationWithSeries(["Low Ink"]);

		await seedTournament({
			name: "Low Ink February",
			startedDaysAgo: 1,
			organizationId: org.id,
		});
		await seedTournament({
			name: "Low Ink January",
			startedDaysAgo: 400,
			organizationId: org.id,
		});

		expect(await recentTournamentNames()).toEqual(["Low Ink February"]);
	});

	test("includes events that belong to no organization", async () => {
		await seedTournament({ name: "Low Ink February", startedDaysAgo: 1 });

		expect(await recentTournamentNames()).toEqual(["Low Ink February"]);
	});
});

describe("findAvatarImgIds", () => {
	const authorId = () => users.id(1);

	beforeEach(async () => {
		await users.create(1);
	});

	test("returns the logos of the edited event and of the copied tournament's event", async () => {
		const copiedLogo = await ImageFactory.create({
			submitterUserId: authorId(),
		});
		const tournamentToCopy = await TournamentFactory.create({
			authorId: authorId(),
			avatarImgId: copiedLogo.id,
		});
		const editedLogo = await ImageFactory.create({
			submitterUserId: authorId(),
		});
		const eventToEdit = await CalendarEventFactory.create({
			authorId: authorId(),
			avatarImgId: editedLogo.id,
		});
		await CalendarEventFactory.create({
			authorId: authorId(),
			hasAvatar: true,
		});

		const imgIds = await CalendarRepository.findAvatarImgIds({
			eventId: eventToEdit.id,
			tournamentId: tournamentToCopy.id,
		});

		expect(imgIds.toSorted((a, b) => a - b)).toEqual(
			[copiedLogo.id, editedLogo.id].toSorted((a, b) => a - b),
		);
	});

	test("returns nothing when neither an event nor a tournament is given", async () => {
		await CalendarEventFactory.create({
			authorId: authorId(),
			hasAvatar: true,
		});

		expect(await CalendarRepository.findAvatarImgIds({})).toEqual([]);
	});
});

describe("deleteById", () => {
	const authorId = () => users.id(1);

	beforeEach(async () => {
		await users.create(5);
	});

	test("deleting a tournament's event deletes the tournament and its chat rooms", async () => {
		const tournament = await TournamentFactory.create({ authorId: authorId() });
		for (const memberUserIds of [
			[users.id(2), users.id(3)],
			[users.id(4), users.id(5)],
		]) {
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds },
				{ isCheckedIn: true },
			);
		}
		await TournamentFactory.startBracket(tournament.id);
		expect(await rowCount("ChatRoom")).toBeGreaterThan(0);

		await CalendarRepository.deleteById(tournament.eventId);

		expect(await rowCount("Tournament")).toBe(0);
		expect(await rowCount("CalendarEvent")).toBe(0);
		expect(await rowCount("ChatRoom")).toBe(0);
	});

	test("deletes an event without a tournament", async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });

		await CalendarRepository.deleteById(event.id);

		expect(await rowCount("CalendarEvent")).toBe(0);
	});

	const rowCount = async (table: "Tournament" | "CalendarEvent" | "ChatRoom") =>
		(
			await db
				.selectFrom(table)
				.select(db.fn.countAll().as("count"))
				.executeTakeFirstOrThrow()
		).count;
});

describe("findAllBetweenTwoTimestamps", () => {
	const authorId = () => users.id(1);

	beforeEach(async () => {
		await users.create(1);
	});

	test("tags only leagues with the virtual LEAGUE tag, ahead of their own tags", async () => {
		await TournamentFactory.create(
			{ authorId: authorId(), name: "League", tags: ["SPECIAL"] },
			{ isLeague: true },
		);
		await TournamentFactory.create({
			authorId: authorId(),
			name: "Tournament",
			tags: ["SPECIAL"],
		});

		const days = await CalendarRepository.findAllBetweenTwoTimestamps({
			startTime: sub(new Date(), { hours: 1 }),
			endTime: new Date(Date.now() + 60 * 60 * 1000),
		});
		const tagsOf = (name: string) =>
			days.flatMap((day) => day.events).find((event) => event.name === name)
				?.tags;

		expect(tagsOf("League")).toEqual(["LEAGUE", "SPECIAL"]);
		expect(tagsOf("Tournament")).toEqual(["SPECIAL"]);
	});

	test("gives a LAN its venue's city and country, an online event none", async () => {
		const lan = await TournamentFactory.create({
			authorId: authorId(),
			name: "LAN",
		});
		await CalendarEventVenueFactory.create({
			eventId: lan.eventId,
			city: "Austin",
			countryCode: "US",
			timezone: "America/Chicago",
		});
		await TournamentFactory.create({ authorId: authorId(), name: "Online" });

		const days = await CalendarRepository.findAllBetweenTwoTimestamps({
			startTime: sub(new Date(), { hours: 1 }),
			endTime: new Date(Date.now() + 60 * 60 * 1000),
		});
		const eventOf = (name: string) =>
			days.flatMap((day) => day.events).find((event) => event.name === name);

		expect(eventOf("LAN")?.venue).toEqual({
			city: "Austin",
			countryCode: "US",
		});
		expect(eventOf("Online")?.venue).toBeNull();
	});
});

describe("logoUrl of the listings", () => {
	const startsAt = add(new Date(), { days: 1 });

	beforeEach(async () => {
		await users.create(1);
	});

	test.each([
		{ why: "approved", isValidated: true },
		{ why: "awaiting approval", isValidated: false },
	])("is public only once approved, a logo $why", async ({ isValidated }) => {
		const logo = await ImageFactory.create(
			{ submitterUserId: users.id(1) },
			{ isValidated },
		);
		const event = await CalendarEventFactory.create({
			authorId: users.id(1),
			avatarImgId: logo.id,
			startTimes: [dateToDatabaseTimestamp(startsAt)],
		});
		await CalendarEventVenueFactory.create({ eventId: event.id });

		const [day] = await CalendarRepository.findAllBetweenTwoTimestamps({
			startTime: sub(startsAt, { hours: 1 }),
			endTime: add(startsAt, { hours: 1 }),
		});
		const [lan] = await CalendarRepository.findAllUpcomingWithVenue();

		const expected = expect.stringContaining(
			isValidated ? logo.url : Config.tournamentDefaultLogo,
		);
		expect(day.events[0].logoUrl).toEqual(expected);
		expect(lan.logoUrl).toEqual(expected);
	});
});

describe("findAllUpcomingWithVenue", () => {
	const authorId = () => users.id(1);

	const createEvent = async ({
		name,
		startTimes,
		isDraft,
		hasVenue = true,
	}: {
		name: string;
		startTimes: Date[];
		isDraft?: boolean;
		hasVenue?: boolean;
	}) => {
		const event = await CalendarEventFactory.create({
			authorId: authorId(),
			name,
			isDraft,
			startTimes: startTimes.map(dateToDatabaseTimestamp),
		});
		if (hasVenue) await CalendarEventVenueFactory.create({ eventId: event.id });

		return event;
	};

	beforeEach(async () => {
		await users.create(1);
	});

	test("lists upcoming and still running events with a venue, soonest first", async () => {
		await createEvent({
			name: "Later",
			startTimes: [add(new Date(), { days: 10 })],
		});
		await createEvent({
			name: "Sooner",
			startTimes: [add(new Date(), { days: 2 })],
		});
		await createEvent({
			name: "Running",
			startTimes: [
				sub(new Date(), { days: 1, hours: 2 }),
				sub(new Date(), { hours: 2 }),
			],
		});
		await createEvent({
			name: "Past",
			startTimes: [sub(new Date(), { days: 3 })],
		});
		await createEvent({
			name: "Online",
			startTimes: [add(new Date(), { days: 1 })],
			hasVenue: false,
		});
		await createEvent({
			name: "Draft",
			startTimes: [add(new Date(), { days: 1 })],
			isDraft: true,
		});

		const events = await CalendarRepository.findAllUpcomingWithVenue();

		expect(events.map((event) => event.name)).toEqual([
			"Running",
			"Sooner",
			"Later",
		]);
	});

	test("gives the event's first day, venue and page", async () => {
		const firstDay = add(new Date(), { days: 2 });
		const event = await createEvent({
			name: "LAN",
			startTimes: [firstDay, add(firstDay, { days: 1 })],
			hasVenue: false,
		});
		const venue = {
			name: "Messukeskus",
			city: "Helsinki",
			countryCode: "FI",
			latitude: 60.2033,
			longitude: 24.9364,
			timezone: "Europe/Helsinki",
		};
		await CalendarEventVenueFactory.create({ eventId: event.id, ...venue });

		const [lan] = await CalendarRepository.findAllUpcomingWithVenue();

		expect(lan.startsAt).toBe(dateToDatabaseTimestamp(firstDay));
		expect(lan.url).toBe(calendarEventPage(event.id));
		expect(lan.venue).toEqual(venue);
	});

	test("links a tournament's venue to the tournament's info page before the start", async () => {
		const tournament = await TournamentFactory.create({
			authorId: authorId(),
			startTimes: [dateToDatabaseTimestamp(add(new Date(), { days: 2 }))],
		});
		await CalendarEventVenueFactory.create({ eventId: tournament.eventId });

		const [lan] = await CalendarRepository.findAllUpcomingWithVenue();

		expect(lan.url).toBe(tournamentInfoPage(tournament.id));
	});

	describe("multi-day tournaments", () => {
		const createLanTournament = async ({
			name,
			startedAgo,
			bracketStartedAgo,
			isFinalized = false,
		}: {
			name: string;
			startedAgo: Duration;
			bracketStartedAgo?: Duration;
			isFinalized?: boolean;
		}) => {
			const overrides = {
				authorId: authorId(),
				name,
				startTimes: [dateToDatabaseTimestamp(sub(new Date(), startedAgo))],
				bracketProgression: [
					{
						name: "Bracket",
						type: "single_elimination" as const,
						requiresCheckIn: false,
						settings: {},
						startTime: bracketStartedAgo
							? dateToDatabaseTimestamp(sub(new Date(), bracketStartedAgo))
							: undefined,
					},
				],
			};
			const tournament = isFinalized
				? await TournamentFactory.createPlayed(overrides, {
						teamRosters: [
							[1, 2, 3, 4].map((n) => users.id(n)),
							[5, 6, 7, 8].map((n) => users.id(n)),
						],
						playedOut: "all",
					})
				: await TournamentFactory.create(overrides);
			await CalendarEventVenueFactory.create({ eventId: tournament.eventId });
		};

		beforeEach(async () => {
			await users.create(8);
		});

		test("keeps a tournament on its second day until it's finalized", async () => {
			await createLanTournament({
				name: "Second day",
				startedAgo: { days: 1, hours: 6 },
			});
			await createLanTournament({
				name: "Finalized",
				startedAgo: { days: 1, hours: 6 },
				isFinalized: true,
			});
			await createLanTournament({
				name: "Forgotten",
				startedAgo: { days: 2, hours: 1 },
			});

			const events = await CalendarRepository.findAllUpcomingWithVenue();

			expect(events.map((event) => event.name)).toEqual(["Second day"]);
		});

		test("keeps a tournament until two days after its last bracket's start time", async () => {
			await createLanTournament({
				name: "Bracket today",
				startedAgo: { days: 3 },
				bracketStartedAgo: { hours: 2 },
			});
			await createLanTournament({
				name: "Bracket long ago",
				startedAgo: { days: 4 },
				bracketStartedAgo: { days: 3 },
			});

			const events = await CalendarRepository.findAllUpcomingWithVenue();

			expect(events.map((event) => event.name)).toEqual(["Bracket today"]);
		});
	});
});

describe("upsertVenue", () => {
	const authorId = () => users.id(1);

	beforeEach(async () => {
		await users.create(1);
	});

	const venue = {
		name: "Hilton Ballroom B",
		address: "500 East Cesar Chavez Street, 78701 Austin, TX, United States",
		city: "Austin",
		countryCode: "US",
		latitude: 30.2636,
		longitude: -97.7397,
		timezone: "America/Chicago",
	};

	test("replaces the event's venue", async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });
		await CalendarEventVenueFactory.create({ eventId: event.id });

		await CalendarRepository.upsertVenue({ eventId: event.id, venue });

		expect((await CalendarRepository.findById(event.id))?.venue).toEqual(venue);
	});

	test("null makes the event online", async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });
		await CalendarEventVenueFactory.create({ eventId: event.id });

		await CalendarRepository.upsertVenue({ eventId: event.id, venue: null });

		expect((await CalendarRepository.findById(event.id))?.venue).toBeNull();
	});

	test("an update that leaves out the venue keeps it", async () => {
		const event = await CalendarEventFactory.create({
			authorId: authorId(),
			venue,
		});
		const found = await CalendarRepository.findById(event.id);
		invariant(found, "expected the event");

		await CalendarRepository.update({
			eventId: event.id,
			authorId: authorId(),
			name: "Renamed",
			description: found.description,
			discordInviteCode: found.discordInviteCode,
			bracketUrl: found.bracketUrl,
			organizationId: null,
			tags: null,
			rules: null,
			startTimes: found.startTimes,
			badges: [],
			mapPickingStyle: "AUTO",
			bracketProgression: null,
		});

		expect((await CalendarRepository.findById(event.id))?.venue).toEqual(venue);
	});
});

describe("update", () => {
	const authorId = () => users.id(1);

	beforeEach(async () => {
		await users.create(1);
	});

	const bracket = (name: string) => ({
		name,
		type: "single_elimination" as const,
		requiresCheckIn: false,
		settings: {},
	});
	const progression = [bracket("A"), bracket("B"), bracket("C")];

	test.each([
		{
			why: "keeps the bracket order when the progression is unchanged",
			newProgression: progression,
			expected: [2, 0, 1],
		},
		{
			why: "moves the bracket order along when a bracket is removed",
			newProgression: [bracket("A"), bracket("C")],
			expected: [1, 0],
		},
	])("$why", async ({ newProgression, expected }) => {
		const tournament = await TournamentFactory.create(
			{ authorId: authorId(), bracketProgression: progression },
			{ bracketOrder: [2, 0, 1] },
		);
		const found = await CalendarRepository.findById(tournament.eventId);
		invariant(found, "expected the event");

		await CalendarRepository.update({
			eventId: tournament.eventId,
			authorId: authorId(),
			name: found.name,
			description: found.description,
			discordInviteCode: found.discordInviteCode,
			bracketUrl: found.bracketUrl,
			organizationId: null,
			tags: null,
			rules: null,
			startTimes: found.startTimes,
			badges: [],
			mapPickingStyle: "TO",
			bracketProgression: newProgression,
		});

		const { settings } = await db
			.selectFrom("Tournament")
			.select("settings")
			.where("id", "=", tournament.id)
			.executeTakeFirstOrThrow();
		expect(settings.bracketOrder).toEqual(expected);
	});
});

describe("upsertReportedScores", () => {
	const authorId = () => users.id(1);
	const playerId = () => users.id(2);
	const otherPlayerId = () => users.id(3);

	beforeEach(async () => {
		await users.create(3);
	});

	const teamResult = (teamName: string, placement: number, userId: number) => ({
		teamName,
		placement,
		players: [{ userId, name: null }],
	});

	const seedHighlightedResults = async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });
		const { teams } = await CalendarEventResultFactory.create({
			eventId: event.id,
			participantCount: 16,
			results: [
				teamResult("Team Olive", 1, playerId()),
				teamResult("Team Rust", 2, otherPlayerId()),
			],
		});
		await ResultHighlightFactory.replaceAll({
			userId: playerId(),
			resultTeamIds: [teams[0].id],
			resultTournamentTeamIds: [],
		});
		await ResultHighlightFactory.replaceAll({
			userId: otherPlayerId(),
			resultTeamIds: [teams[1].id],
			resultTournamentTeamIds: [],
		});

		return event;
	};

	const highlightedTeamNames = async (userId: number) =>
		(
			await UserRepository.findResultsByUserId(userId, {
				showHighlightsOnly: true,
			})
		).map((result) => result.teamName);

	test("keeps players' highlights of the results when they are reported again", async () => {
		const event = await seedHighlightedResults();

		await CalendarRepository.upsertReportedScores({
			eventId: event.id,
			participantCount: 17,
			results: [
				teamResult("Team Rust", 1, otherPlayerId()),
				teamResult("Team Olive (typo fixed)", 2, playerId()),
			],
		});

		expect(await highlightedTeamNames(playerId())).toEqual([
			"Team Olive (typo fixed)",
		]);
		expect(await highlightedTeamNames(otherPlayerId())).toEqual(["Team Rust"]);
	});

	test("drops the highlight of a player no longer in the results", async () => {
		const event = await seedHighlightedResults();

		await CalendarRepository.upsertReportedScores({
			eventId: event.id,
			participantCount: 16,
			results: [teamResult("Team Rust", 1, otherPlayerId())],
		});

		expect(await UserRepository.hasHighlightedResultsByUserId(playerId())).toBe(
			false,
		);
		expect(await highlightedTeamNames(otherPlayerId())).toEqual(["Team Rust"]);
	});
});

describe("findById", () => {
	const authorId = () => users.id(1);

	beforeEach(async () => {
		await users.create(1);
	});

	const eventStarting = (...days: Array<Duration>) =>
		CalendarEventFactory.create({
			authorId: authorId(),
			startTimes: days.map((duration) =>
				dateToDatabaseTimestamp(add(new Date(), duration)),
			),
		});

	test("returns null for an unknown id", async () => {
		expect(await CalendarRepository.findById(999)).toBeNull();
	});

	test("lists the start times soonest first", async () => {
		const event = await eventStarting({ days: 2 }, { days: 1 });

		const found = await CalendarRepository.findById(event.id);
		invariant(found, "expected the event");

		expect(found.startTimes).toHaveLength(2);
		expect(found.startTimes[0]).toBeLessThan(found.startTimes[1]);
	});

	test.each([
		{
			why: "an upcoming event can be edited and deleted by its author",
			days: [{ days: 1 }],
			expected: { EDIT: true, DELETE: true, REPORT_WINNERS: false },
		},
		{
			why: "a past event can be edited and have its winners reported",
			days: [{ days: -1 }],
			expected: { EDIT: true, DELETE: false, REPORT_WINNERS: true },
		},
		{
			why: "an event whose second day is still ahead can't have its winners reported yet",
			days: [{ days: -1 }, { days: 1 }],
			expected: { EDIT: true, DELETE: false, REPORT_WINNERS: false },
		},
	])("$why", async ({ days, expected }) => {
		const event = await eventStarting(...days);

		const found = await CalendarRepository.findById(event.id);
		invariant(found, "expected the event");

		expect({
			EDIT: found.permissions.EDIT.includes(authorId()),
			DELETE: found.permissions.DELETE.includes(authorId()),
			REPORT_WINNERS: found.permissions.REPORT_WINNERS.includes(authorId()),
		}).toEqual(expected);
	});
});

describe("findResultsByEventId", () => {
	const authorId = () => users.id(1);
	const playerId = () => users.id(2);

	beforeEach(async () => {
		await users.create(2);
	});

	test("lists the teams best placement first, players without an account by name", async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });
		await CalendarEventResultFactory.create({
			eventId: event.id,
			results: [
				{
					teamName: "Team Rust",
					placement: 2,
					players: [{ userId: null, name: "No Account" }],
				},
				{
					teamName: "Team Olive",
					placement: 1,
					players: [{ userId: playerId(), name: null }],
				},
			],
		});

		const results = await CalendarRepository.findResultsByEventId(event.id);

		expect(results.map((team) => team.teamName)).toEqual([
			"Team Olive",
			"Team Rust",
		]);
		expect(results[0].players[0].id).toBe(playerId());
		expect(results[1].players[0]).toMatchObject({
			id: null,
			name: "No Account",
		});
	});

	test("returns nothing for an event without reported results", async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });

		expect(await CalendarRepository.findResultsByEventId(event.id)).toEqual([]);
	});
});

describe("findTopThreeResultsByEventIds", () => {
	const authorId = () => users.id(1);

	beforeEach(async () => {
		await users.create(5);
	});

	test("returns a row per player of the teams placing in the top three", async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });
		await CalendarEventResultFactory.create({
			eventId: event.id,
			results: [1, 2, 3, 4].map((placement) => ({
				teamName: `Team ${placement}`,
				placement,
				players: [{ userId: users.id(placement + 1), name: null }],
			})),
		});

		const rows = await CalendarRepository.findTopThreeResultsByEventIds([
			event.id,
		]);

		expect(rows.map((row) => row.placement).sort()).toEqual([1, 2, 3]);
		expect(rows.map((row) => row.id)).not.toContain(users.id(5));
	});

	test("returns nothing for no events", async () => {
		expect(await CalendarRepository.findTopThreeResultsByEventIds([])).toEqual(
			[],
		);
	});
});

describe("insert", () => {
	const authorId = () => users.id(1);
	const staffId = () => users.id(2);

	beforeEach(async () => {
		await users.create(2);
	});

	const baseArgs = () => ({
		name: "Inserted",
		authorId: authorId(),
		tags: null,
		description: null,
		discordInviteCode: null,
		bracketUrl: "https://sendou.ink",
		organizationId: null,
		rules: null,
		startTimes: [dateToDatabaseTimestamp(add(new Date(), { days: 1 }))],
		badges: [],
		mapPickingStyle: "AUTO" as const,
		bracketProgression: null,
	});

	const tournamentArgs = () => ({
		...baseArgs(),
		isFullTournament: true,
		bracketProgression: [
			{
				name: "Main",
				type: "single_elimination" as const,
				requiresCheckIn: false,
				settings: {},
			},
		],
	});

	test("adds a calendar event without a tournament", async () => {
		const { eventId, tournamentId } = await CalendarRepository.insert({
			...baseArgs(),
			isFullTournament: false,
		});

		expect(tournamentId).toBeNull();
		expect((await CalendarRepository.findById(eventId))?.name).toBe("Inserted");
	});

	test("adds a tournament with its event", async () => {
		const { eventId, tournamentId } = await CalendarRepository.insert(
			tournamentArgs(),
		);

		expect(tournamentId).not.toBeNull();
		expect((await CalendarRepository.findById(eventId))?.tournamentId).toBe(
			tournamentId,
		);
	});

	test("copies the staff of the copied tournament, the author left out", async () => {
		const copied = await TournamentFactory.create({ authorId: authorId() });
		await TournamentStaffFactory.create({
			tournamentId: copied.id,
			userId: staffId(),
			role: "ORGANIZER",
		});

		const { tournamentId } = await CalendarRepository.insert({
			...tournamentArgs(),
			tournamentToCopyId: copied.id,
		});
		invariant(tournamentId, "expected a tournament");

		const staff = await db
			.selectFrom("TournamentStaff")
			.select(["userId", "role"])
			.where("tournamentId", "=", tournamentId)
			.execute();
		expect(staff).toEqual([{ userId: staffId(), role: "ORGANIZER" }]);
	});

	test.each([
		{
			why: "lists a regular tournament",
			isTest: false,
			isDraft: false,
			isListed: true,
		},
		{
			why: "hides a test tournament",
			isTest: true,
			isDraft: false,
			isListed: false,
		},
		{ why: "hides a draft", isTest: false, isDraft: true, isListed: false },
	])("$why on the calendar", async ({ isTest, isDraft, isListed }) => {
		const { eventId } = await CalendarRepository.insert({
			...tournamentArgs(),
			isTest,
			isDraft,
		});

		const listed = await CalendarRepository.findAllBetweenTwoTimestamps({
			startTime: new Date(),
			endTime: add(new Date(), { days: 2 }),
		});
		const listedIds = listed
			.flatMap((time) => time.events)
			.map((event) => event.id);
		if (isListed) {
			expect(listedIds).toContain(eventId);
		} else {
			expect(listedIds).not.toContain(eventId);
		}
	});
});

describe("withVenue", () => {
	const authorId = () => users.id(1);

	beforeEach(async () => {
		await users.create(1);
	});

	const venueOf = (eventId: number) =>
		db
			.selectFrom("CalendarEvent")
			.select(CalendarRepository.withVenue)
			.where("CalendarEvent.id", "=", eventId)
			.executeTakeFirstOrThrow();

	test("selects the venue of a LAN", async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });
		await CalendarEventVenueFactory.create({
			eventId: event.id,
			name: "Messukeskus",
			city: "Helsinki",
			countryCode: "FI",
			timezone: "Europe/Helsinki",
		});

		expect((await venueOf(event.id)).venue).toMatchObject({
			name: "Messukeskus",
			city: "Helsinki",
			countryCode: "FI",
			timezone: "Europe/Helsinki",
		});
	});

	test("is null for an online event", async () => {
		const event = await CalendarEventFactory.create({ authorId: authorId() });

		expect((await venueOf(event.id)).venue).toBeNull();
	});
});
