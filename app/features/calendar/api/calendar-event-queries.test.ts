import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import { calendarNewSearchParams } from "../calendar-search-params";
import * as queries from "./calendar-event-queries";

const users = UserFactory.pool();

const orgOwnerId = () => users.id(1);
const staffId = () => users.id(2);
const outsiderId = () => users.id(3);

describe("eventForm", () => {
	beforeEach(async () => {
		await users.create(3);
		await UserFactory.grant(staffId(), { patronTier: 2 });
		await UserFactory.grant(outsiderId(), { patronTier: 2 });
	});

	test("does not prefill an organization the user can't add events for", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: orgOwnerId() },
			{ isEstablished: true },
		);
		const tournament = await TournamentFactory.create({
			authorId: orgOwnerId(),
			organizationId: org.id,
		});
		await TournamentStaffFactory.create({
			tournamentId: tournament.id,
			userId: staffId(),
			role: "ORGANIZER",
		});

		const data = await readQuery(
			() =>
				queries.eventForm({
					...calendarNewSearchParams.parse(new URLSearchParams()),
					copyEventId: tournament.eventId,
				}),
			{ user: staffId() },
		);

		const prefilledOrganizationId = data.eventToCopy?.organization?.id ?? null;
		const selectableOrganizationIds = data.organizations.flatMap((option) =>
			typeof option === "string" ? [] : [option.id],
		);

		expect(data.eventToCopy).toBeDefined();
		expect(
			prefilledOrganizationId === null ||
				selectableOrganizationIds.includes(prefilledOrganizationId),
		).toBe(true);
	});

	test("copies a draft tournament only for its organizers", async () => {
		const draft = await TournamentFactory.create({
			authorId: orgOwnerId(),
			isDraft: true,
		});
		await TournamentStaffFactory.create({
			tournamentId: draft.id,
			userId: staffId(),
			role: "ORGANIZER",
		});

		const copyAs = async (userId: number) => {
			const data = await readQuery(
				() =>
					queries.eventForm({
						...calendarNewSearchParams.parse(new URLSearchParams()),
						copyEventId: draft.eventId,
					}),
				{ user: userId },
			);

			return data.eventToCopy;
		};

		expect(await copyAs(outsiderId())).toBeUndefined();
		expect(await copyAs(staffId())).toBeDefined();
	});

	test.each([
		{ why: "copied", param: "copyEventId", field: "eventToCopy" },
		{ why: "edited", param: "eventId", field: "eventToEdit" },
	] as const)(
		"sends only what the form reads of a tournament being $why",
		async ({ param, field }) => {
			await UserFactory.grant(orgOwnerId(), { patronTier: 2 });
			const tournament = await TournamentFactory.create({
				authorId: orgOwnerId(),
			});

			const data = await readQuery(
				() =>
					queries.eventForm({
						...calendarNewSearchParams.parse(new URLSearchParams()),
						[param]: tournament.eventId,
					}),
				{ user: orgOwnerId() },
			);

			const formTournament = data[field]?.tournament;
			expect(Object.keys(formTournament ?? {})).toEqual(["ctx"]);
			expect(Object.keys(formTournament?.ctx ?? {})).toEqual([
				"settings",
				"startsAt",
			]);
		},
	);
});

describe("eventForm: logo", () => {
	beforeEach(async () => {
		await users.create(3);
		await UserFactory.grant(outsiderId(), { patronTier: 2 });
	});

	const createLogo = (isValidated: boolean) =>
		ImageFactory.create({ submitterUserId: orgOwnerId() }, { isValidated });

	const formData = (
		params: { eventId: number } | { copyEventId: number },
		userId: number,
	) =>
		readQuery(
			() =>
				queries.eventForm({
					...calendarNewSearchParams.parse(new URLSearchParams()),
					...params,
				}),
			{ user: userId },
		);

	test("awaiting approval is loaded for the author editing the event", async () => {
		const logo = await createLogo(false);
		const event = await CalendarEventFactory.create({
			authorId: orgOwnerId(),
			avatarImgId: logo.id,
		});

		const data = await formData({ eventId: event.id }, orgOwnerId());

		expect(data.eventToEdit?.logoUrl).toContain(logo.url);
	});

	test("of a calendar event is not copied", async () => {
		const logo = await createLogo(true);
		const event = await CalendarEventFactory.create({
			authorId: orgOwnerId(),
			avatarImgId: logo.id,
		});

		const data = await formData({ copyEventId: event.id }, outsiderId());

		expect(data.eventToCopy).toBeDefined();
		expect(data.eventToCopy?.logoUrl).toBeNull();
	});

	test.each([
		{ why: "approved is copied", isValidated: true },
		{ why: "awaiting approval is not copied", isValidated: false },
	])("of a tournament $why", async ({ isValidated }) => {
		const logo = await createLogo(isValidated);
		const tournament = await TournamentFactory.create({
			authorId: orgOwnerId(),
			avatarImgId: logo.id,
		});

		const data = await formData(
			{ copyEventId: tournament.eventId },
			outsiderId(),
		);

		expect(data.eventToCopy).toBeDefined();
		expect(data.eventToCopy?.logoUrl).toEqual(
			isValidated ? expect.stringContaining(logo.url) : null,
		);
	});
});

describe("eventForm: editing an event of someone else", () => {
	beforeEach(async () => {
		await users.create(3);
		await UserFactory.grant(outsiderId(), { patronTier: 2 });
	});

	test("reveals nothing of the event", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: orgOwnerId() },
			{ isEstablished: true },
		);
		const badge = await BadgeFactory.create(null, {
			managerIds: [orgOwnerId()],
		});
		const tournament = await TournamentFactory.create({
			authorId: orgOwnerId(),
			organizationId: org.id,
			badges: [badge.id],
			isDraft: true,
		});

		const data = await readQuery(
			() =>
				queries.eventForm({
					...calendarNewSearchParams.parse(new URLSearchParams()),
					eventId: tournament.eventId,
				}),
			{ user: outsiderId() },
		);

		expect(data.eventToEdit).toBeUndefined();
		expect(data.isAddingTournament).toBe(false);
		expect(
			data.organizations.some(
				(option) => typeof option !== "string" && option.id === org.id,
			),
		).toBe(false);
		expect(data.badgeOptions.map((option) => option.id)).not.toContain(
			badge.id,
		);
	});
});
