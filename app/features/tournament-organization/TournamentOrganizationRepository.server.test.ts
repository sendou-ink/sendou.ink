import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import { Config } from "~/config";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as CalendarEventResultFactory from "~/db/seed/factories/CalendarEventResultFactory";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Series from "./core/Series";
import * as TournamentOrganizationRepository from "./TournamentOrganizationRepository.server";
import { seedOrgEventWithParticipants } from "./test-utils";
import { TOURNAMENT_SERIES_EVENTS_PER_PAGE } from "./tournament-organization-constants";

const users = UserFactory.pool();

describe("findByUserId", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("returns organizations where user is a member", async () => {
		const [org1, org2] = await TournamentOrganizationFactory.createMany(2, {
			ownerId: users.id(1),
		});

		const result = await TournamentOrganizationRepository.findByUserId(
			users.id(1),
		);

		expect(result).toHaveLength(2);
		expect(result.map((org) => org.id).sort((a, b) => a - b)).toEqual(
			[org1.id, org2.id].sort((a, b) => a - b),
		);
	});

	test("filters organizations by role when roles parameter is provided", async () => {
		const org1 = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await TournamentOrganizationFactory.create(
			{ ownerId: users.id(2) },
			{ members: [{ userId: users.id(1), role: "ORGANIZER" }] },
		);

		const adminOrgs = await TournamentOrganizationRepository.findByUserId(
			users.id(1),
			{ roles: ["ADMIN"] },
		);
		const allOrgs = await TournamentOrganizationRepository.findByUserId(
			users.id(1),
		);

		expect(adminOrgs).toHaveLength(1);
		expect(adminOrgs[0].id).toBe(org1.id);
		expect(allOrgs).toHaveLength(2);
	});

	test("leaves out archived organizations", async () => {
		const activeOrg = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await TournamentOrganizationFactory.create(
			{ ownerId: users.id(1) },
			{ isArchived: true },
		);

		const result = await TournamentOrganizationRepository.findByUserId(
			users.id(1),
		);

		expect(result.map((org) => org.id)).toEqual([activeOrg.id]);
	});

	test("returns empty array when user is not a member of any organization", async () => {
		await TournamentOrganizationFactory.create({ ownerId: users.id(1) });

		const result = await TournamentOrganizationRepository.findByUserId(
			users.id(2),
		);

		expect(result).toHaveLength(0);
	});
});

describe("findEventsByMonth", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	const seedOrgEventAt = async (startTime: Temporal.Instant) => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await CalendarEventFactory.create({
			authorId: users.id(1),
			organizationId: org.id,
			startTimes: [startTime],
		});

		return org;
	};

	test("includes an event starting within the timezone margin before the month", async () => {
		const org = await seedOrgEventAt(
			Temporal.Instant.from("2024-12-31T22:00:00Z"),
		);

		const events = await TournamentOrganizationRepository.findEventsByMonth({
			month: 0,
			year: 2025,
			organizationId: org.id,
		});

		expect(events).toHaveLength(1);
	});

	test("includes an event starting within the timezone margin after the month", async () => {
		// Jan 31, 6 PM in America/Los_Angeles: rendered into the January grid for viewers west of UTC
		const org = await seedOrgEventAt(
			Temporal.Instant.from("2025-02-01T02:00:00Z"),
		);

		const events = await TournamentOrganizationRepository.findEventsByMonth({
			month: 0,
			year: 2025,
			organizationId: org.id,
		});

		expect(events).toHaveLength(1);
	});
});

describe("findEventsByMonth: logoUrl", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test.each([
		{ why: "approved", isValidated: true, expected: expect.any(String) },
		{ why: "awaiting approval", isValidated: false, expected: null },
	])(
		"of a calendar event with a logo $why is $expected",
		async ({ isValidated, expected }) => {
			const org = await TournamentOrganizationFactory.create({
				ownerId: users.id(1),
			});
			const logo = await ImageFactory.create(
				{ submitterUserId: users.id(1) },
				{ isValidated },
			);
			await CalendarEventFactory.create({
				authorId: users.id(1),
				organizationId: org.id,
				avatarImgId: logo.id,
				startTimes: [Temporal.Instant.from("2025-01-15T12:00:00Z")],
			});

			const [event] = await TournamentOrganizationRepository.findEventsByMonth({
				month: 0,
				year: 2025,
				organizationId: org.id,
			});

			expect(event.logoUrl).toEqual(expected);
		},
	);

	test("of a tournament without a logo is the default one", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await TournamentFactory.create({
			authorId: users.id(1),
			organizationId: org.id,
			startTimes: [Temporal.Instant.from("2025-01-15T12:00:00Z")],
		});

		const [event] = await TournamentOrganizationRepository.findEventsByMonth({
			month: 0,
			year: 2025,
			organizationId: org.id,
		});

		expect(event.logoUrl).toContain(Config.tournamentDefaultLogo);
	});
});

describe("findPaginatedEventsBySeries", () => {
	const NEWEST_EVENT_STARTED_AT = Temporal.Instant.from("2023-11-14T22:13:20Z");
	const EVENT_COUNT = TOURNAMENT_SERIES_EVENTS_PER_PAGE + 1;

	beforeEach(async () => {
		await users.create(1);
	});

	/** One event per day going back from the newest, so `Low Ink #0` is the newest of the series. */
	const seedSeries = async (organizationId: number) => {
		for (const nth of R.range(0, EVENT_COUNT)) {
			await CalendarEventFactory.create({
				authorId: users.id(1),
				organizationId,
				name: `Low Ink #${nth}`,
				startTimes: [NEWEST_EVENT_STARTED_AT.subtract({ hours: 24 * nth })],
			});
		}
	};

	const eventsOnPage = (organizationId: number, page: number) =>
		TournamentOrganizationRepository.findPaginatedEventsBySeries({
			organizationId,
			eventNameFilter: { include: ["Low Ink"], exclude: [] },
			page,
		});

	test("pages the events of the series newest first", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await seedSeries(org.id);

		const firstPage = await eventsOnPage(org.id, 1);
		const secondPage = await eventsOnPage(org.id, 2);

		expect(firstPage.map((event) => event.name)).toEqual(
			R.range(0, TOURNAMENT_SERIES_EVENTS_PER_PAGE).map(
				(nth) => `Low Ink #${nth}`,
			),
		);
		expect(secondPage.map((event) => event.name)).toEqual([
			`Low Ink #${EVENT_COUNT - 1}`,
		]);
	});

	test("leaves out the events of other series", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await CalendarEventFactory.create({
			authorId: users.id(1),
			organizationId: org.id,
			name: "Low Ink #1",
			startTimes: [NEWEST_EVENT_STARTED_AT],
		});
		await CalendarEventFactory.create({
			authorId: users.id(1),
			organizationId: org.id,
			name: "Paddling Pool #1",
			startTimes: [NEWEST_EVENT_STARTED_AT],
		});

		const events = await eventsOnPage(org.id, 1);

		expect(events.map((event) => event.name)).toEqual(["Low Ink #1"]);
	});
});

describe("searchByName", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test.each([
		{ orgName: "Café", query: "cafe", expected: true, why: "unaccented" },
		{ orgName: "Café", query: "CAFÉ", expected: true, why: "accented capital" },
		{ orgName: "Кубок", query: "кубок", expected: true, why: "Cyrillic" },
		{
			orgName: "100 Percent",
			query: "100%",
			expected: false,
			why: "% literal",
		},
	])(
		"matches '$query' to '$orgName' is $expected ($why)",
		async ({ orgName, query, expected }) => {
			await TournamentOrganizationFactory.create({
				name: orgName,
				ownerId: users.id(1),
			});

			const orgs = await TournamentOrganizationRepository.searchByName({
				query,
				limit: 10,
			});

			expect(orgs.map((org) => org.name)).toEqual(expected ? [orgName] : []);
		},
	);

	test("leaves out archived organizations", async () => {
		await TournamentOrganizationFactory.create({
			name: "Active Cup",
			ownerId: users.id(1),
		});
		await TournamentOrganizationFactory.create(
			{ name: "Archived Cup", ownerId: users.id(1) },
			{ isArchived: true },
		);

		const orgs = await TournamentOrganizationRepository.searchByName({
			query: "cup",
			limit: 10,
		});

		expect(orgs.map((org) => org.name)).toEqual(["Active Cup"]);
	});
});

describe("findOneById", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("finds an organization", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		expect(
			(await TournamentOrganizationRepository.findOneById(org.id))?.id,
		).toBe(org.id);
	});

	test("leaves out an archived organization", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: users.id(1) },
			{ isArchived: true },
		);

		expect(
			await TournamentOrganizationRepository.findOneById(org.id),
		).toBeUndefined();
	});
});

describe("countOrganizationsByUserId", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("leaves out archived organizations", async () => {
		await TournamentOrganizationFactory.create({ ownerId: users.id(1) });
		await TournamentOrganizationFactory.create(
			{ ownerId: users.id(1) },
			{ isArchived: true },
		);

		expect(
			await TournamentOrganizationRepository.countOrganizationsByUserId(
				users.id(1),
			),
		).toBe(1);
	});
});

describe("hasPlayedTournament", () => {
	beforeEach(async () => {
		await users.create(4);
	});

	test("is false without tournaments", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		expect(
			await TournamentOrganizationRepository.hasPlayedTournament(org.id),
		).toBe(false);
	});

	test("is false when the tournament isn't finalized", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await TournamentFactory.create({
			authorId: users.id(1),
			organizationId: org.id,
		});

		expect(
			await TournamentOrganizationRepository.hasPlayedTournament(org.id),
		).toBe(false);
	});

	test("is true with a finalized tournament", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await TournamentFactory.createPlayed(
			{
				authorId: users.id(1),
				organizationId: org.id,
				minMembersPerTeam: 2,
			},
			{
				teamRosters: [
					[users.id(1), users.id(2)],
					[users.id(3), users.id(4)],
				],
				playedOut: "all",
			},
		);

		expect(
			await TournamentOrganizationRepository.hasPlayedTournament(org.id),
		).toBe(true);
	});
});

describe("findAllEventsBySeries", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test.each([
		{ seriesName: "Low Ink", eventName: "LOW INK #1", why: "ASCII" },
		{ seriesName: "Été Cup", eventName: "Été Cup #1", why: "French É" },
		{ seriesName: "Über Cup", eventName: "ÜBER CUP #1", why: "German Ü" },
		{ seriesName: "Кубок", eventName: "Кубок #1", why: "Cyrillic" },
	])(
		"matches the event the way Series.matchesEventName does ($why)",
		async ({ seriesName, eventName }) => {
			const org = await TournamentOrganizationFactory.create(
				{ ownerId: users.id(1) },
				{
					series: [
						{ name: seriesName, description: null, showLeaderboard: true },
					],
				},
			);
			await CalendarEventFactory.create({
				authorId: users.id(1),
				organizationId: org.id,
				name: eventName,
				startTimes: [Temporal.Instant.from("2023-11-14T22:13:20Z")],
			});
			const organization = await TournamentOrganizationRepository.findBySlug(
				org.slug,
			);

			const events =
				await TournamentOrganizationRepository.findAllEventsBySeries({
					organizationId: org.id,
					eventNameFilter: {
						include: organization!.series[0].substringMatches,
						exclude: [],
					},
				});

			expect(events).toHaveLength(1);
		},
	);

	test.each([
		{ seriesName: "Teacup", expected: ["Teacup #48"] },
		{ seriesName: "Teacup Specials", expected: ["Teacup Specials #3"] },
	])(
		"leaves the events of a more specific series out of $seriesName",
		async ({ seriesName, expected }) => {
			const org = await TournamentOrganizationFactory.create(
				{ ownerId: users.id(1) },
				{
					series: ["Teacup", "Teacup Specials"].map((name) => ({
						name,
						description: null,
						showLeaderboard: true,
					})),
				},
			);
			const eventIdsByName = new Map<string, number>();
			for (const name of ["Teacup #48", "Teacup Specials #3"]) {
				const event = await CalendarEventFactory.create({
					authorId: users.id(1),
					organizationId: org.id,
					name,
					startTimes: [Temporal.Instant.from("2023-11-14T22:13:20Z")],
				});
				eventIdsByName.set(name, event.id);
			}
			const organization = await TournamentOrganizationRepository.findBySlug(
				org.slug,
			);
			const series = organization!.series.find((s) => s.name === seriesName)!;

			const events =
				await TournamentOrganizationRepository.findAllEventsBySeries({
					organizationId: org.id,
					eventNameFilter: Series.eventNameFilter({
						series,
						organizationSeries: organization!.series,
					}),
				});

			expect(events.map((event) => event.eventId)).toEqual(
				expected.map((name) => eventIdsByName.get(name)),
			);
		},
	);

	test("treats LIKE wildcards in the series name literally", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		await CalendarEventFactory.create({
			authorId: users.id(1),
			organizationId: org.id,
			name: "100 Percent Cup",
			startTimes: [Temporal.Instant.from("2023-11-14T22:13:20Z")],
		});

		const events = await TournamentOrganizationRepository.findAllEventsBySeries(
			{
				organizationId: org.id,
				eventNameFilter: { include: ["100% cup"], exclude: [] },
			},
		);

		expect(events).toEqual([]);
	});
});

describe("countActiveParticipants", () => {
	const WINDOW_START = Temporal.Instant.from("2023-11-14T22:13:20Z");
	const WINDOW_END = WINDOW_START.add({ hours: 24 * 31 });
	const IN_WINDOW = WINDOW_START.add({ hours: 24 });

	const countForOrg = (organizationId: number) =>
		TournamentOrganizationRepository.countActiveParticipants({
			organizationId,
			startTime: WINDOW_START,
			endTime: WINDOW_END,
		});

	beforeEach(async () => {
		await users.create(5);
	});

	test("counts distinct participants across the organization's events in the window", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		await seedOrgEventWithParticipants({
			organizationId: org.id,
			startTime: IN_WINDOW,
			participantUserIds: [users.id(1), users.id(2)],
		});
		await seedOrgEventWithParticipants({
			organizationId: org.id,
			startTime: IN_WINDOW,
			participantUserIds: [users.id(2), users.id(3)],
		});

		// users 1, 2, 3 — user 2 played in both events but is counted once
		expect(await countForOrg(org.id)).toBe(3);
	});

	test("excludes teams that did not check in", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		await seedOrgEventWithParticipants({
			organizationId: org.id,
			startTime: IN_WINDOW,
			participantUserIds: [users.id(1), users.id(2)],
			checkIn: "none",
		});

		expect(await countForOrg(org.id)).toBe(0);
	});

	test("excludes teams that checked out", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		await seedOrgEventWithParticipants({
			organizationId: org.id,
			startTime: IN_WINDOW,
			participantUserIds: [users.id(1), users.id(2)],
			checkIn: "out",
		});

		expect(await countForOrg(org.id)).toBe(0);
	});

	test("excludes events outside the time window", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		await seedOrgEventWithParticipants({
			organizationId: org.id,
			startTime: WINDOW_END.add({ hours: 24 }),
			participantUserIds: [users.id(1), users.id(2)],
		});

		expect(await countForOrg(org.id)).toBe(0);
	});

	test("excludes other organizations' events", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		const otherOrg = await TournamentOrganizationFactory.create({
			ownerId: users.id(2),
		});

		await seedOrgEventWithParticipants({
			organizationId: otherOrg.id,
			startTime: IN_WINDOW,
			participantUserIds: [users.id(1), users.id(2), users.id(3)],
		});

		expect(await countForOrg(org.id)).toBe(0);
	});

	test("returns 0 when the organization has no events", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		expect(await countForOrg(org.id)).toBe(0);
	});
});

describe("findAllSeriesWinsByUserId", () => {
	const FIRST_EVENT_STARTED_AT = Temporal.Instant.from("2023-11-14T22:13:20Z");

	const winnerId = () => users.id(1);
	const loserId = () => users.id(2);

	beforeEach(async () => {
		await users.create(2);
	});

	const seedPlayedEvent = async ({
		organizationId,
		name,
		startTime,
		winnerUserId = winnerId(),
	}: {
		organizationId: number;
		name: string;
		startTime: Temporal.Instant;
		winnerUserId?: number;
	}) => {
		const loserUserId = winnerUserId === winnerId() ? loserId() : winnerId();

		const { id } = await TournamentFactory.createPlayed(
			{
				authorId: winnerUserId,
				organizationId,
				name,
				startTimes: [startTime],
				minMembersPerTeam: 1,
			},
			{ teamRosters: [[winnerUserId], [loserUserId]], playedOut: "all" },
		);

		return id;
	};

	const winsInSeries = ({
		organizationId,
		excludeTournamentId = 0,
	}: {
		organizationId: number;
		excludeTournamentId?: number;
	}) =>
		TournamentOrganizationRepository.findAllSeriesWinsByUserId({
			organizationId,
			eventNameFilter: { include: ["Low Ink"], exclude: [] },
			userId: winnerId(),
			excludeTournamentId,
		});

	test("returns the events of the series won by the user, oldest first", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		await seedPlayedEvent({
			organizationId: org.id,
			name: "Low Ink February",
			startTime: FIRST_EVENT_STARTED_AT.add({ hours: 24 }),
		});
		await seedPlayedEvent({
			organizationId: org.id,
			name: "Low Ink January",
			startTime: FIRST_EVENT_STARTED_AT,
		});

		const wins = await winsInSeries({ organizationId: org.id });

		expect(wins.map((win) => win.name)).toEqual([
			"Low Ink January",
			"Low Ink February",
		]);
		expect(wins[0].startTime).toEqual(FIRST_EVENT_STARTED_AT);
	});

	const seedReportedEvent = async ({
		organizationId,
		name,
		startTime,
		winnerUserId = winnerId(),
	}: {
		organizationId: number;
		name: string;
		startTime: Temporal.Instant;
		winnerUserId?: number;
	}) => {
		const event = await CalendarEventFactory.create({
			authorId: winnerUserId,
			organizationId,
			name,
			startTimes: [startTime],
		});

		await CalendarEventResultFactory.create({
			eventId: event.id,
			participantCount: 2,
			results: [
				{
					teamName: "Winners",
					placement: 1,
					players: [{ userId: winnerUserId, name: null }],
				},
			],
		});
	};

	test("includes events whose results were reported by hand", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		await seedReportedEvent({
			organizationId: org.id,
			name: "Low Ink January",
			startTime: FIRST_EVENT_STARTED_AT,
		});
		await seedReportedEvent({
			organizationId: org.id,
			name: "Low Ink February",
			startTime: FIRST_EVENT_STARTED_AT.add({ hours: 24 }),
			winnerUserId: loserId(),
		});

		const wins = await winsInSeries({ organizationId: org.id });

		expect(wins.map((win) => win.name)).toEqual(["Low Ink January"]);
	});

	test("excludes events of the organization outside the series", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		await seedPlayedEvent({
			organizationId: org.id,
			name: "Paddling Pool",
			startTime: FIRST_EVENT_STARTED_AT,
		});

		expect(await winsInSeries({ organizationId: org.id })).toHaveLength(0);
	});

	test("excludes events of another organization", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});
		const otherOrg = await TournamentOrganizationFactory.create({
			ownerId: users.id(2),
		});

		await seedPlayedEvent({
			organizationId: otherOrg.id,
			name: "Low Ink January",
			startTime: FIRST_EVENT_STARTED_AT,
		});

		expect(await winsInSeries({ organizationId: org.id })).toHaveLength(0);
	});

	test("excludes events the user did not win", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		await seedPlayedEvent({
			organizationId: org.id,
			name: "Low Ink January",
			startTime: FIRST_EVENT_STARTED_AT,
			winnerUserId: loserId(),
		});

		expect(await winsInSeries({ organizationId: org.id })).toHaveLength(0);
	});

	test("excludes the tournament the wins are looked up for", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: users.id(1),
		});

		const tournamentId = await seedPlayedEvent({
			organizationId: org.id,
			name: "Low Ink January",
			startTime: FIRST_EVENT_STARTED_AT,
		});

		expect(
			await winsInSeries({
				organizationId: org.id,
				excludeTournamentId: tournamentId,
			}),
		).toHaveLength(0);
	});
});

describe("update", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	const series = (name: string, id?: number) => ({
		id,
		name,
		description: null,
		showLeaderboard: false,
		helpdeskWebhookUrl: null,
	});

	const seriesOf = async (slug: string) =>
		(await TournamentOrganizationRepository.findBySlug(slug))?.series ?? [];

	test("keeps the ids of saved series, adding new ones and deleting removed ones", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: users.id(1), name: "Sendou.ink" },
			{ series: [series("PICNIC"), series("Low Ink"), series("Swim or Sink")] },
		);
		const [picnic, lowInk] = await seriesOf(org.slug);

		await TournamentOrganizationRepository.update({
			id: org.id,
			name: "Sendou.ink",
			description: null,
			socials: null,
			helpdeskWebhookUrl: null,
			members: [{ userId: users.id(1), role: "ADMIN", roleDisplayName: null }],
			series: [
				series("PICNIC", picnic.id),
				series("Low Ink Weekly", lowInk.id),
				series("Proving Grounds"),
			],
			badges: [],
		});

		const saved = await seriesOf(org.slug);
		expect(saved.map((s) => [s.name, s.substringMatches]).sort()).toEqual([
			["Low Ink Weekly", ["low ink weekly"]],
			["PICNIC", ["picnic"]],
			["Proving Grounds", ["proving grounds"]],
		]);
		expect(saved.find((s) => s.name === "PICNIC")?.id).toBe(picnic.id);
		expect(saved.find((s) => s.name === "Low Ink Weekly")?.id).toBe(lowInk.id);
	});
});
