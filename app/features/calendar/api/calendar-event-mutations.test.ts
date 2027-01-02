import { addDays, subDays } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { REGULAR_USER_TEST_ID } from "~/db/seed/constants";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as ScrimPostFactory from "~/db/seed/factories/ScrimPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as TrophyFactory from "~/db/seed/factories/TrophyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as CalendarRepository from "~/features/calendar/CalendarRepository.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import { imageDataUrl } from "~/features/img-upload/tests/fixtures";
import * as rootQueries from "~/features/layout/api/root-queries";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as ScrimMapListRepository from "~/features/scrims/ScrimMapListRepository.server";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import * as organizationQueries from "~/features/tournament-organization/api/organization-queries";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import * as XpTrophy from "~/features/trophies/core/XpTrophy";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	assertResponseErrored,
	callMutation,
	type TestUser,
} from "~/utils/Test";
import {
	type CalendarNewFormValues,
	calendarNewFormValues,
} from "../tests/fixtures";
import * as mutations from "./calendar-event-mutations";
import * as queries from "./calendar-event-queries";

vi.mock("~/features/img-upload/s3.server", () => ({
	uploadImmutableToS3: vi.fn(),
}));

/** Saves the event form as `user`, its redirect or error toast returned as the `Response` it is. */
const saveEvent = (
	values: CalendarNewFormValues,
	{ user }: { user: TestUser },
) =>
	callMutation(() => mutations.saveEvent(values as never), { user }).catch(
		(error: unknown) => {
			if (error instanceof Response && error.status < 400) return error;
			throw error;
		},
	) as Promise<Response & { fieldErrors: Record<string, string> }>;

/** The id of the event a save went to: the page of a calendar event, or of a tournament its own. */
const savedEventId = async (res: unknown) => {
	const location = res instanceof Response ? res.headers.get("Location") : null;
	invariant(location, "expected a redirect to the saved event");
	const tournamentId = location.match(/^\/to\/(\d+)/)?.[1];

	return tournamentId
		? (await tournamentFromDB(Number(tournamentId))).ctx.eventId
		: Number(location.split("/").at(-1));
};

const revalidatedQueries = (answer: unknown) =>
	(answer as Response).headers.get("X-Revalidate")?.split(",") ?? [];

const deleteAs = (user: TestUser, eventId: number) =>
	callMutation(() => mutations.deleteEvent(eventId), { user }).catch(
		(error: unknown) => {
			if (error instanceof Response && error.status === 302) return error;
			throw error;
		},
	);

/** What the form holds for a calendar event in a week instead of a tournament. */
const calendarEventFields = {
	toToolsEnabled: false,
	date: [addDays(new Date(), 7).toISOString() as never],
	startTime: null,
	bracketUrl: "https://example.com",
};

const users = UserFactory.pool();

const badgeManagingAuthorId = () => users.id(1);
const teamPickAuthorId = () => users.id(5);
const teamPickTeamMemberIds = () => users.ids(4);

describe("saveEvent: editing an event with badge prizes", () => {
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

		await saveEvent(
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

		await saveEvent(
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

describe("saveEvent: bracket URL", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });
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
		const res = await saveEvent(
			calendarNewFormValues({ ...calendarEventFields, bracketUrl }),
			{ user: "regular" },
		);

		expect(res.fieldErrors.bracketUrl).toBe(expectedError);
	});

	test("tournament with no bracket URL gets the default one", async () => {
		const res = await saveEvent(calendarNewFormValues({ bracketUrl: "" }), {
			user: "regular",
		});

		expect(res.fieldErrors).toBeUndefined();

		const created = await CalendarRepository.findById(await savedEventId(res));
		expect(created?.bracketUrl).toBe("https://sendou.ink");
	});
});

describe("saveEvent: copying a tournament", () => {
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
			saveEvent(calendarNewFormValues({ tournamentToCopyId: draft.id }), {
				user: "regular",
			}),
		).rejects.toMatchObject({ status: 404 });
	});
});

describe("saveEvent: team picked tournament", () => {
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

		const res = await saveEvent(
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

		const created = await CalendarRepository.findById(await savedEventId(res));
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

		const res = await saveEvent(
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

describe("saveEvent: organization the user no longer organizes in", () => {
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

		await saveEvent(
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

describe("saveEvent: removing the organization on edit", () => {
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
			saveEvent(removeOrganizationFields(tournament.eventId), {
				user: orgAdminAuthorId(),
			}),
		).rejects.toMatchObject({ status: 403 });

		expect(
			(await CalendarRepository.findById(tournament.eventId))?.organization?.id,
		).toBe(org.id);
	});

	test("tournament adder author can remove it", async () => {
		const { tournament } = await seedOrgTournament(adderAuthorId);

		await saveEvent(removeOrganizationFields(tournament.eventId), {
			user: "regular",
		});

		expect(
			(await CalendarRepository.findById(tournament.eventId))?.organization,
		).toBeNull();
	});
});

describe("saveEvent: trophy prize", () => {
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
		saveEvent(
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

		const created = await CalendarRepository.findById(await savedEventId(res), {
			includeTrophy: true,
		});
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

describe("saveEvent: venue", () => {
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

	test("LAN tournament is created with its venue", async () => {
		const res = await saveEvent(calendarNewFormValues(lanFields), {
			user: "regular",
		});

		const created = await CalendarRepository.findById(await savedEventId(res));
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
		const res = await saveEvent(
			calendarNewFormValues({ ...lanFields, isLan: false }),
			{ user: "regular" },
		);

		const created = await CalendarRepository.findById(await savedEventId(res));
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
		const res = await saveEvent(
			calendarNewFormValues({ ...lanFields, ...overrides }),
			{ user: "regular" },
		);

		expect(res.fieldErrors[field]).toBe("forms:errors.required");
	});

	test("LAN calendar event is created with its venue", async () => {
		const res = await saveEvent(
			calendarNewFormValues({ ...lanFields, ...calendarEventFields }),
			{ user: "regular" },
		);

		expect(
			(await CalendarRepository.findById(await savedEventId(res)))?.venue?.name,
		).toBe("Hilton Ballroom B");
	});

	test.each([
		{ why: "tournament", fields: {} },
		{ why: "calendar event", fields: calendarEventFields },
	])("$why can't pick the LAN tag, a venue implies it", async ({ fields }) => {
		const res = await saveEvent(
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
		const res = await saveEvent(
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
		const eventId = await savedEventId(
			await saveEvent(calendarNewFormValues(lanFields), { user: "regular" }),
		);
		const created = await CalendarRepository.findById(eventId);
		invariant(created?.tournamentId, "expected a tournament");
		await TournamentStationRepository.setStations({
			tournamentId: created.tournamentId,
			stations: [],
			autoAssign: false,
		});

		await saveEvent(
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
		const eventId = await savedEventId(
			await saveEvent(
				calendarNewFormValues({ ...lanFields, isLan: createdAsLan }),
				{ user: "regular" },
			),
		);

		const res = await saveEvent(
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
		const eventId = await savedEventId(
			await saveEvent(calendarNewFormValues(lanFields), { user: "regular" }),
		);

		await saveEvent(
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
		const eventId = await savedEventId(
			await saveEvent(
				calendarNewFormValues({
					...lanFields,
					...calendarEventFields,
					isLan: createdAsLan,
				}),
				{ user: "regular" },
			),
		);

		await saveEvent(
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

describe("saveEvent: helpdesk", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });
	});

	test("saves the helpdesk switch and its note to read before asking", async () => {
		const eventId = await savedEventId(
			await saveEvent(
				calendarNewFormValues({
					helpdeskEnabled: true,
					helpdeskReadBeforeAsking: "Check the rules first",
				}),
				{ user: "regular" },
			),
		);
		const created = await CalendarRepository.findById(eventId);
		invariant(created?.tournamentId, "expected a tournament to be created");

		const tournament = await tournamentFromDB(created.tournamentId);
		expect(tournament.ctx.settings.helpdesk).toEqual({
			enabled: true,
			readBeforeAsking: "Check the rules first",
		});
	});
});

describe("saveEvent: logo", () => {
	const newLogo = async () => ({
		type: "NEW" as const,
		dataUrl: await imageDataUrl("webp"),
	});

	const savedLogo = async (eventId: number) => ({
		public: (await CalendarRepository.findById(eventId))?.logoUrl,
		toEditors: (
			await CalendarRepository.findById(eventId, {
				includeUnvalidatedLogo: true,
			})
		)?.logoUrl,
	});

	test("waits for a moderator when added to a calendar event", async () => {
		await UserFactory.createRegular();

		const res = await saveEvent(
			calendarNewFormValues({
				...calendarEventFields,
				avatarImgId: await newLogo(),
			}),
			{ user: "regular" },
		);

		expect(await savedLogo(await savedEventId(res))).toEqual({
			public: null,
			toEditors: expect.stringContaining("/img-"),
		});
		expect(await ImageRepository.findAllUnvalidated()).toEqual([
			expect.objectContaining({ usage: "EVENT_LOGO" }),
		]);
	});

	test("is public right away on a supporter's calendar event", async () => {
		await UserFactory.createRegular(null, { patronTier: 2 });

		const res = await saveEvent(
			calendarNewFormValues({
				...calendarEventFields,
				avatarImgId: await newLogo(),
			}),
			{ user: "regular" },
		);

		expect((await savedLogo(await savedEventId(res))).public).toEqual(
			expect.stringContaining("/img-"),
		);
	});

	test("is public right away on a tournament", async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });

		const res = await saveEvent(
			calendarNewFormValues({ avatarImgId: await newLogo() }),
			{ user: "regular" },
		);

		expect((await savedLogo(await savedEventId(res))).public).toEqual(
			expect.stringContaining("/img-"),
		);
	});

	test("is public right away when a tournament is edited", async () => {
		const organizer = await UserFactory.createRegular(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});
		const tournament = await TournamentFactory.create({
			authorId: organizer.id,
		});

		await saveEvent(
			calendarNewFormValues({
				eventToEditId: tournament.eventId,
				avatarImgId: await newLogo(),
			}),
			{ user: "regular" },
		);

		expect((await savedLogo(tournament.eventId)).public).toEqual(
			expect.stringContaining("/img-"),
		);
	});

	test("waits for a moderator when a calendar event is edited as if it was a tournament", async () => {
		const author = await UserFactory.createRegular();
		const event = await CalendarEventFactory.create({ authorId: author.id });

		await saveEvent(
			calendarNewFormValues({
				eventToEditId: event.id,
				avatarImgId: await newLogo(),
			}),
			{ user: "regular" },
		);

		expect(await savedLogo(event.id)).toEqual({
			public: null,
			toEditors: expect.stringContaining("/img-"),
		});
	});

	test("is kept when a calendar event is edited", async () => {
		const author = await UserFactory.createRegular();
		const logo = await ImageFactory.create({ submitterUserId: author.id });
		const event = await CalendarEventFactory.create({
			authorId: author.id,
			avatarImgId: logo.id,
		});

		await saveEvent(
			calendarNewFormValues({
				...calendarEventFields,
				eventToEditId: event.id,
				avatarImgId: { type: "EXISTING", imgId: logo.id, url: logo.url },
			}),
			{ user: "regular" },
		);

		expect((await CalendarRepository.findById(event.id))?.avatarImgId).toBe(
			logo.id,
		);
	});
});

describe("saveEvent: the pages showing the event", () => {
	test("are loaded again when going back to them after saving an edit", async () => {
		const author = await UserFactory.createRegular(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});
		const tournament = await TournamentFactory.create({ authorId: author.id });

		const res = await saveEvent(
			calendarNewFormValues({
				eventToEditId: tournament.eventId,
				name: "Low Ink (edited)",
				bracketUrl: "https://sendou.ink",
			}),
			{ user: "regular" },
		);

		expect(revalidatedQueries(res)).toEqual(
			expect.arrayContaining([
				queries.eventForm.key,
				tournamentQueries.tournamentRules.key,
				organizationQueries.organizationEvents.key,
			]),
		);
	});
});

describe("saveEvent and deleteEvent: the sidebar's events", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["TOURNAMENT_ORGANIZER"] });
		ShowcaseTournaments.clearCachedTournaments();
		ShowcaseTournaments.clearParticipationInfoMap();
	});

	const hostedTournamentNames = async () => {
		const { organizingFor } =
			await ShowcaseTournaments.upcomingOfUser(REGULAR_USER_TEST_ID);

		return organizingFor.map((tournament) => tournament.name);
	};

	const createTournament = () =>
		TournamentFactory.create({
			authorId: REGULAR_USER_TEST_ID,
			name: "Low Ink",
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 1))],
		});

	test("are refreshed with the tournament added", async () => {
		const res = await saveEvent(calendarNewFormValues(), {
			user: "regular",
		});

		expect(revalidatedQueries(res)).toContain(rootQueries.layoutData.key);
	});

	test("show the edited tournament's new name", async () => {
		const tournament = await createTournament();
		expect(await hostedTournamentNames()).toEqual(["Low Ink"]);

		const res = await saveEvent(
			calendarNewFormValues({
				eventToEditId: tournament.eventId,
				name: "Low Ink (edited)",
				bracketUrl: "https://sendou.ink",
			}),
			{ user: "regular" },
		);

		expect(revalidatedQueries(res)).toContain(rootQueries.layoutData.key);
		expect(await hostedTournamentNames()).toEqual(["Low Ink (edited)"]);
	});

	test("are refreshed without the tournament deleted", async () => {
		const tournament = await createTournament();

		const res = await deleteAs("regular", tournament.eventId);

		expect(revalidatedQueries(res)).toContain(rootQueries.layoutData.key);
	});

	test("are left alone by a calendar event, which they never list", async () => {
		const res = await saveEvent(
			calendarNewFormValues({
				...calendarEventFields,
			}),
			{ user: "regular" },
		);

		expect(revalidatedQueries(res)).not.toContain(rootQueries.layoutData.key);
	});
});

describe("deleteEvent", () => {
	test("doesn't let a user delete someone else's tournament", async () => {
		const admin = await UserFactory.createAdmin();
		await UserFactory.createRegular();
		const tournament = await TournamentFactory.create({
			authorId: admin.id,
		});

		await expect(deleteAs("regular", tournament.eventId)).rejects.toMatchObject(
			{ status: 403 },
		);

		const eventAfter = await CalendarRepository.findById(tournament.eventId);
		expect(eventAfter, "the tournament was deleted").toBeTruthy();
	});

	test("lets the author delete their own not-yet-started tournament", async () => {
		await UserFactory.createAdmin();
		const regular = await UserFactory.createRegular();
		const tournament = await TournamentFactory.create({
			authorId: regular.id,
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});

		await deleteAs("regular", tournament.eventId);

		const eventAfter = await CalendarRepository.findById(tournament.eventId);
		expect(eventAfter).toBeNull();
	});

	test("lets the author delete a tournament whose start time passed without it ever starting", async () => {
		await UserFactory.createAdmin();
		const regular = await UserFactory.createRegular();
		const tournament = await TournamentFactory.create({
			authorId: regular.id,
			startTimes: [dateToDatabaseTimestamp(subDays(new Date(), 2))],
		});

		await deleteAs("regular", tournament.eventId);

		const eventAfter = await CalendarRepository.findById(tournament.eventId);
		expect(eventAfter).toBeNull();
	});

	test("lets the author delete their not-yet-started tournament after a scrim used its map pool", async () => {
		await UserFactory.createAdmin();
		const regular = await UserFactory.createRegular();
		const scrimHost = await UserFactory.create();
		const scrimGuest = await UserFactory.create();
		const tournament = await TournamentFactory.create({
			authorId: regular.id,
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});
		const scrimPost = await ScrimPostFactory.create(
			{ users: [{ userId: scrimHost.id, isOwner: 1 }] },
			{
				requests: [
					{ users: [{ userId: scrimGuest.id, isOwner: 1 }], isAccepted: true },
				],
				mapLists: [
					{ side: "ALPHA", source: "TOURNAMENT", tournamentId: tournament.id },
				],
			},
		);

		await deleteAs("regular", tournament.eventId);

		const eventAfter = await CalendarRepository.findById(tournament.eventId);
		expect(eventAfter).toBeNull();
		expect(
			await ScrimMapListRepository.findMapListsByScrimPostId(scrimPost.id),
		).toMatchObject([{ side: "ALPHA", tournament: undefined, mapList: [] }]);
	});

	test("lets an admin of an established organization delete its tournament", async () => {
		const admin = await UserFactory.createAdmin();
		await UserFactory.createRegular();
		const orgAdmin = await UserFactory.create();
		const organization = await TournamentOrganizationFactory.create(
			{ ownerId: orgAdmin.id },
			{ isEstablished: true },
		);
		const tournament = await TournamentFactory.create({
			authorId: admin.id,
			organizationId: organization.id,
		});

		await deleteAs(orgAdmin.id, tournament.eventId);

		const eventAfter = await CalendarRepository.findById(tournament.eventId);
		expect(eventAfter).toBeNull();
	});
});
