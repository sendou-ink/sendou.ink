import { addDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as TrophyFactory from "~/db/seed/factories/TrophyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as CalendarRepository from "~/features/calendar/CalendarRepository.server";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import * as XpTrophy from "~/features/trophies/core/XpTrophy";
import { invariant } from "~/utils/invariant";
import { assertResponseErrored, wrappedAction } from "~/utils/Test";
import type { calendarNewSchema } from "../calendar-new-schemas";
import { calendarNewFormValues } from "../tests/fixtures";
import { action } from "./calendar.new.server";

const editAction = wrappedAction<typeof calendarNewSchema>({
	action,
	isJsonSubmission: true,
});

const users = UserFactory.pool();

const badgeManagingAuthorId = () => users.id(1);
const teamPickAuthorId = () => users.id(5);
const teamPickTeamMemberIds = () => users.ids(4);

describe("calendar new action: editing an event with badge prizes", () => {
	let orgAdminId: number;

	beforeEach(async () => {
		orgAdminId = (await UserFactory.createRegular()).id;
		await users.create(1);
	});

	const seedTournamentWithBadge = async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: orgAdminId },
			{
				isEstablished: true,
				members: [{ userId: badgeManagingAuthorId(), role: "ADMIN" }],
			},
		);
		const badge = await BadgeFactory.create(null, {
			managerIds: [badgeManagingAuthorId()],
		});
		const tournament = await TournamentFactory.create({
			authorId: badgeManagingAuthorId(),
			organizationId: org.id,
			name: "Low Ink",
			badges: [badge.id],
		});

		return { org, badge, tournament };
	};

	const editFields = ({
		eventId,
		organizationId,
		badgeIds,
	}: {
		eventId: number;
		organizationId: number;
		badgeIds: number[];
	}) =>
		calendarNewFormValues({
			eventToEditId: eventId,
			name: "Low Ink (edited)",
			organizationId: String(organizationId),
			bracketUrl: "https://sendou.ink",
			badges: badgeIds,
		});

	const badgePrizeIds = async (eventId: number) =>
		(
			await CalendarRepository.findById(eventId, { includeBadgePrizes: true })
		)?.badgePrizes?.map((badge) => badge.id);

	test("org admin editing keeps the badge the author attached", async () => {
		const { org, badge, tournament } = await seedTournamentWithBadge();

		await editAction(
			editFields({
				eventId: tournament.eventId,
				organizationId: org.id,
				badgeIds: [badge.id],
			}),
			{ user: "regular" },
		);

		const edited = await CalendarRepository.findById(tournament.eventId, {
			includeBadgePrizes: true,
		});
		expect(edited?.name).toBe("Low Ink (edited)");
		expect(edited?.badgePrizes?.map((prize) => prize.id)).toEqual([badge.id]);
	});

	test("badge managing author editing keeps the badge", async () => {
		const { org, badge, tournament } = await seedTournamentWithBadge();

		await editAction(
			editFields({
				eventId: tournament.eventId,
				organizationId: org.id,
				badgeIds: [badge.id],
			}),
			{ user: badgeManagingAuthorId() },
		);

		expect(await badgePrizeIds(tournament.eventId)).toEqual([badge.id]);
	});
});

describe("calendar new action: bracket URL", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });
	});

	const newEventFields = (
		overrides: Partial<Parameters<typeof editAction>[0]>,
	) =>
		calendarNewFormValues({
			toToolsEnabled: false,
			date: [addDays(new Date(), 7).toISOString() as never],
			startTime: null,
			...overrides,
		});

	test.each([
		{
			why: "missing",
			bracketUrl: "",
			expectedError: "forms:errors.bracketUrlRequired",
		},
		{
			why: "javascript: protocol",
			bracketUrl: "javascript:alert(1)",
			expectedError: "forms:errors.invalidUrl",
		},
	])("rejects bracket URL ($why)", async ({ bracketUrl, expectedError }) => {
		const res = await editAction(newEventFields({ bracketUrl }), {
			user: "regular",
		});

		expect(res.fieldErrors.bracketUrl).toBe(expectedError);
	});

	test("tournament with no bracket URL gets the default one", async () => {
		const res = await editAction(
			newEventFields({
				toToolsEnabled: true,
				date: [],
				startTime: addDays(new Date(), 7).toISOString() as never,
			}),
			{ user: "regular" },
		);

		expect(res.fieldErrors).toBeUndefined();

		const location =
			res instanceof Response ? res.headers.get("Location") : null;
		invariant(location, "expected a redirect to the created event");

		const created = await CalendarRepository.findById(
			Number(location.split("/").at(-1)),
		);
		expect(created?.bracketUrl).toBe("https://sendou.ink");
	});
});

describe("calendar new action: copying a tournament", () => {
	const draftOrganizerId = () => users.id(1);
	const draftStaffId = () => users.id(2);

	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });
		await users.create(2);
	});

	test("refuses to copy a draft tournament of someone else", async () => {
		const draft = await TournamentFactory.create({
			authorId: draftOrganizerId(),
			isDraft: true,
		});
		await TournamentStaffFactory.create({
			tournamentId: draft.id,
			userId: draftStaffId(),
			role: "ORGANIZER",
		});

		await expect(
			editAction(calendarNewFormValues({ tournamentToCopyId: draft.id }), {
				user: "regular",
			}),
		).rejects.toThrow("404");
	});
});

describe("calendar new action: team picked tournament", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });
		await users.create(5);
	});

	test("saves the team pick settings and the custom pool", async () => {
		const customPool = new MapPool({
			...MapPool.EMPTY.parsed,
			SZ: [1, 2, 3, 4, 5],
			TC: [6, 7, 8],
		});

		const res = await editAction(
			calendarNewFormValues({
				mapPickingStyle: "AUTO",
				teamPickModes: ["TC", "SZ"],
				teamPickCounts: [{ mode: "TC", count: 2 }],
				teamPickPool: "CUSTOM",
				pool: customPool.serialized,
			}),
			{ user: "regular" },
		);

		expect(res.fieldErrors).toBeUndefined();

		const location =
			res instanceof Response ? res.headers.get("Location") : null;
		invariant(location, "expected a redirect to the created event");

		const created = await CalendarRepository.findById(
			Number(location.split("/").at(-1)),
		);
		invariant(created?.tournamentId, "expected a tournament to be created");

		const tournament = await tournamentFromDB(created.tournamentId);
		expect(tournament.teamPickSettings).toEqual({
			modes: [
				{ mode: "SZ", count: 4 },
				{ mode: "TC", count: 2 },
			],
			pool: "CUSTOM",
		});
		expect(new MapPool(tournament.ctx.toSetMapPool).serialized).toBe(
			customPool.serialized,
		);
	});

	test("changing the pick settings resets the teams' picks and checks them out", async () => {
		const tournament = await TournamentFactory.create({
			authorId: teamPickAuthorId(),
			mapPickingStyle: "AUTO",
			teamPick: { modes: [{ mode: "SZ", count: 2 }], pool: "ALL" },
		});
		await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: teamPickTeamMemberIds(),
				mapPool: new MapPool({ ...MapPool.EMPTY.parsed, SZ: [1, 2] }),
			},
			{ isCheckedIn: true },
		);

		const res = await editAction(
			calendarNewFormValues({
				eventToEditId: tournament.eventId,
				bracketUrl: "https://sendou.ink",
				mapPickingStyle: "AUTO",
				teamPickModes: ["SZ"],
				teamPickCounts: [{ mode: "SZ", count: 3 }],
				teamPickPool: "ALL",
			}),
			{ user: teamPickAuthorId() },
		);
		expect(res.fieldErrors).toBeUndefined();

		const edited = await tournamentFromDB(tournament.id);
		expect(edited.ctx.teams[0].hasMapPool).toBe(0);
		expect(edited.ctx.teams[0].checkIns).toEqual([]);
	});
});

describe("calendar new action: organization the user no longer organizes in", () => {
	const orgOwnerId = () => users.id(1);
	const demotedAuthorId = () => users.id(2);

	beforeEach(async () => {
		await users.create(2);
	});

	test("author demoted to a member can still edit their tournament", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: orgOwnerId() },
			{
				isEstablished: true,
				members: [{ userId: demotedAuthorId(), role: "MEMBER" }],
			},
		);
		const tournament = await TournamentFactory.create({
			authorId: demotedAuthorId(),
			organizationId: org.id,
			name: "Low Ink",
		});

		await editAction(
			calendarNewFormValues({
				eventToEditId: tournament.eventId,
				name: "Low Ink (edited)",
				organizationId: String(org.id),
				bracketUrl: "https://sendou.ink",
			}),
			{ user: demotedAuthorId() },
		);

		expect((await CalendarRepository.findById(tournament.eventId))?.name).toBe(
			"Low Ink (edited)",
		);
	});
});

describe("calendar new action: removing the organization on edit", () => {
	const orgOwnerId = () => users.id(1);
	const orgAdminAuthorId = () => users.id(2);
	let adderAuthorId: number;

	beforeEach(async () => {
		adderAuthorId = (
			await UserFactory.createRegular(null, {
				roles: ["TOURNAMENT_ORGANIZER"],
			})
		).id;
		await users.create(2);
	});

	const seedOrgTournament = async (authorId: number) => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: orgOwnerId() },
			{
				isEstablished: true,
				members: [{ userId: orgAdminAuthorId(), role: "ADMIN" }],
			},
		);
		const tournament = await TournamentFactory.create({
			authorId,
			organizationId: org.id,
		});

		return { org, tournament };
	};

	const removeOrganizationFields = (eventId: number) =>
		calendarNewFormValues({
			eventToEditId: eventId,
			organizationId: "",
			bracketUrl: "https://sendou.ink",
		});

	test("author without the tournament adder role can't remove it", async () => {
		const { org, tournament } = await seedOrgTournament(orgAdminAuthorId());

		await expect(
			editAction(removeOrganizationFields(tournament.eventId), {
				user: orgAdminAuthorId(),
			}),
		).rejects.toThrow("403");

		expect(
			(await CalendarRepository.findById(tournament.eventId))?.organization?.id,
		).toBe(org.id);
	});

	test("tournament adder author can remove it", async () => {
		const { tournament } = await seedOrgTournament(adderAuthorId);

		await editAction(removeOrganizationFields(tournament.eventId), {
			user: "regular",
		});

		expect(
			(await CalendarRepository.findById(tournament.eventId))?.organization,
		).toBeNull();
	});
});

describe("calendar new action: trophy prize", () => {
	const otherOrgOwnerId = () => users.id(1);

	let orgId: number;
	let otherOrgId: number;

	beforeEach(async () => {
		const organizer = await UserFactory.createRegular(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});
		await users.create(1);
		orgId = (
			await TournamentOrganizationFactory.create(
				{ ownerId: organizer.id },
				{ isEstablished: true },
			)
		).id;
		otherOrgId = (
			await TournamentOrganizationFactory.create({
				ownerId: otherOrgOwnerId(),
			})
		).id;
	});

	const createTournament = (args: {
		organizationId: number | null;
		trophyId: number;
	}) =>
		editAction(
			calendarNewFormValues({
				organizationId: args.organizationId ? String(args.organizationId) : "",
				trophyId: args.trophyId,
			}),
			{ user: "regular" },
		);

	test("attaches a trophy of the tournament's organization", async () => {
		const trophy = await TrophyFactory.create({ organizationId: orgId });

		const res = await createTournament({
			organizationId: orgId,
			trophyId: trophy.id,
		});

		const location =
			res instanceof Response ? res.headers.get("Location") : null;
		invariant(location, "expected a redirect to the created event");
		const created = await CalendarRepository.findById(
			Number(location.split("/").at(-1)),
			{ includeTrophy: true },
		);
		expect(created?.trophy?.id).toBe(trophy.id);
	});

	test.each([
		{
			why: "X Power trophy, no organization",
			eventOrg: "NONE",
			trophyOrg: "NONE",
			code: XpTrophy.VARIANTS[0].code,
		},
		{
			why: "trophy of a deleted organization, no organization",
			eventOrg: "NONE",
			trophyOrg: "NONE",
			code: null,
		},
		{
			why: "special trophy of the organization",
			eventOrg: "OWN",
			trophyOrg: "OWN",
			code: XpTrophy.VARIANTS[0].code,
		},
		{
			why: "another organization's trophy",
			eventOrg: "OWN",
			trophyOrg: "OTHER",
			code: null,
		},
	] as const)(
		"rejects the trophy ($why)",
		async ({ eventOrg, trophyOrg, code }) => {
			const orgIdOf = (org: "NONE" | "OWN" | "OTHER") =>
				org === "NONE" ? null : org === "OWN" ? orgId : otherOrgId;
			const trophy = await TrophyFactory.create({
				organizationId: orgIdOf(trophyOrg),
				code,
			});

			const res = await createTournament({
				organizationId: orgIdOf(eventOrg),
				trophyId: trophy.id,
			});

			assertResponseErrored(res, "Trophy does not belong");
		},
	);
});

describe("calendar new action: venue", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });
	});

	const lanFields = {
		isLan: true,
		venueAddress: {
			address: "500 East Cesar Chavez Street, 78701 Austin, TX, United States",
			city: "Austin",
			countryCode: "US",
			latitude: 30.2636,
			longitude: -97.7397,
		},
		venueName: "Hilton Ballroom B",
		venueTimezone: "America/Chicago",
	};

	const calendarEventFields = {
		toToolsEnabled: false,
		date: [addDays(new Date(), 7).toISOString() as never],
		startTime: null,
		bracketUrl: "https://example.com",
	};

	const createdEventId = (res: unknown) => {
		const location =
			res instanceof Response ? res.headers.get("Location") : null;
		invariant(location, "expected a redirect to the created event");

		return Number(location.split("/").at(-1));
	};

	test("LAN tournament is created with its venue", async () => {
		const res = await editAction(calendarNewFormValues(lanFields), {
			user: "regular",
		});

		const created = await CalendarRepository.findById(createdEventId(res));
		invariant(created?.tournamentId, "expected a tournament");
		const tournament = await tournamentFromDB(created.tournamentId);

		expect(created.venue).toEqual({
			name: "Hilton Ballroom B",
			...lanFields.venueAddress,
			timezone: "America/Chicago",
		});
		expect(tournament.isLan).toBe(true);
		expect(tournament.venue?.name).toBe("Hilton Ballroom B");
	});

	test("online tournament ignores leftover venue fields", async () => {
		const res = await editAction(
			calendarNewFormValues({ ...lanFields, isLan: false }),
			{ user: "regular" },
		);

		const created = await CalendarRepository.findById(createdEventId(res));
		invariant(created?.tournamentId, "expected a tournament");

		expect(created.venue).toBeNull();
		expect((await tournamentFromDB(created.tournamentId)).isLan).toBe(false);
	});

	test.each([
		{
			why: "address",
			field: "venueAddress",
			overrides: { venueAddress: null },
		},
		{ why: "name", field: "venueName", overrides: { venueName: "" } },
		{
			why: "timezone",
			field: "venueTimezone",
			overrides: { venueTimezone: null },
		},
		{
			why: "unknown timezone",
			field: "venueTimezone",
			overrides: { venueTimezone: "Mars/Olympus_Mons" },
		},
	] as const)("LAN requires the venue's $why", async ({ field, overrides }) => {
		const res = await editAction(
			calendarNewFormValues({ ...lanFields, ...overrides }),
			{ user: "regular" },
		);

		expect(res.fieldErrors[field]).toBe("forms:errors.required");
	});

	test("LAN calendar event is created with its venue", async () => {
		const res = await editAction(
			calendarNewFormValues({ ...lanFields, ...calendarEventFields }),
			{ user: "regular" },
		);

		expect(
			(await CalendarRepository.findById(createdEventId(res)))?.venue?.name,
		).toBe("Hilton Ballroom B");
	});

	test.each([
		{ why: "tournament", fields: {} },
		{ why: "calendar event", fields: calendarEventFields },
	])("$why can't pick the LAN tag, a venue implies it", async ({ fields }) => {
		const res = await editAction(
			// a submission the form can't build, its tag type has no LAN
			calendarNewFormValues({
				...lanFields,
				...fields,
				tags: ["LAN" as never],
			}),
			{ user: "regular" },
		);

		expect(res.fieldErrors["tags[0]"]).toBeDefined();
	});

	test("LAN calendar event requires its venue", async () => {
		const res = await editAction(
			calendarNewFormValues({
				...lanFields,
				...calendarEventFields,
				venueName: "",
			}),
			{ user: "regular" },
		);

		expect(res.fieldErrors.venueName).toBe("forms:errors.required");
	});

	test("editing keeps auto-assign stations turned off", async () => {
		const eventId = createdEventId(
			await editAction(calendarNewFormValues(lanFields), { user: "regular" }),
		);
		const created = await CalendarRepository.findById(eventId);
		invariant(created?.tournamentId, "expected a tournament");
		await TournamentStationRepository.setStations({
			tournamentId: created.tournamentId,
			stations: [],
			autoAssign: false,
		});

		await editAction(
			calendarNewFormValues({
				...lanFields,
				name: "Renamed",
				eventToEditId: eventId,
			}),
			{ user: "regular" },
		);

		expect(
			(await tournamentFromDB(created.tournamentId)).autoAssignsStations,
		).toBe(false);
	});

	test.each([
		{ why: "off", createdAsLan: true },
		{ why: "on", createdAsLan: false },
	])("turning LAN $why on edit is rejected", async ({ createdAsLan }) => {
		const eventId = createdEventId(
			await editAction(
				calendarNewFormValues({ ...lanFields, isLan: createdAsLan }),
				{ user: "regular" },
			),
		);

		const res = await editAction(
			calendarNewFormValues({
				...lanFields,
				isLan: !createdAsLan,
				eventToEditId: eventId,
			}),
			{ user: "regular" },
		);

		assertResponseErrored(res, "can't switch between LAN and online");
		expect(Boolean((await CalendarRepository.findById(eventId))?.venue)).toBe(
			createdAsLan,
		);
	});

	test("editing a LAN tournament updates its venue", async () => {
		const eventId = createdEventId(
			await editAction(calendarNewFormValues(lanFields), { user: "regular" }),
		);

		await editAction(
			calendarNewFormValues({
				...lanFields,
				venueName: "Hilton Ballroom C",
				eventToEditId: eventId,
			}),
			{ user: "regular" },
		);

		expect((await CalendarRepository.findById(eventId))?.venue?.name).toBe(
			"Hilton Ballroom C",
		);
	});

	test.each([
		{ why: "off", createdAsLan: true },
		{ why: "on", createdAsLan: false },
	])("editing a calendar event can turn LAN $why", async ({ createdAsLan }) => {
		const eventId = createdEventId(
			await editAction(
				calendarNewFormValues({
					...lanFields,
					...calendarEventFields,
					isLan: createdAsLan,
				}),
				{ user: "regular" },
			),
		);

		await editAction(
			calendarNewFormValues({
				...lanFields,
				...calendarEventFields,
				isLan: !createdAsLan,
				eventToEditId: eventId,
			}),
			{ user: "regular" },
		);

		expect(Boolean((await CalendarRepository.findById(eventId))?.venue)).toBe(
			!createdAsLan,
		);
	});
});

describe("calendar new action: helpdesk", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });
	});

	test("saves the helpdesk switch and its note to read before asking", async () => {
		const res = await editAction(
			calendarNewFormValues({
				helpdeskEnabled: true,
				helpdeskReadBeforeAsking: "Check the rules first",
			}),
			{ user: "regular" },
		);

		const location =
			res instanceof Response ? res.headers.get("Location") : null;
		invariant(location, "expected a redirect to the created event");
		const created = await CalendarRepository.findById(
			Number(location.split("/").at(-1)),
		);
		invariant(created?.tournamentId, "expected a tournament to be created");

		const tournament = await tournamentFromDB(created.tournamentId);
		expect(tournament.ctx.settings.helpdesk).toEqual({
			enabled: true,
			readBeforeAsking: "Check the rules first",
		});
	});
});
