import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { wrappedLoader } from "~/utils/Test";
import { CALENDAR_NEW_PAGE } from "~/utils/urls";
import { calendarNewSearchParams } from "../calendar-search-params";
import { loader } from "./calendar.new.server";

const calendarNewLoader = wrappedLoader<Awaited<ReturnType<typeof loader>>>({
	loader,
});

const users = UserFactory.pool();

const orgOwnerId = () => users.id(1);
const staffId = () => users.id(2);
const outsiderId = () => users.id(3);

describe("calendar new loader: copying a tournament", () => {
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

		const data = await calendarNewLoader({
			user: staffId(),
			url: calendarNewSearchParams.href(CALENDAR_NEW_PAGE, {
				copyEventId: tournament.eventId,
			}),
		});
		if (data instanceof Response) throw new Error("expected loader data");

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
			const data = await calendarNewLoader({
				user: userId,
				url: calendarNewSearchParams.href(CALENDAR_NEW_PAGE, {
					copyEventId: draft.eventId,
				}),
			});
			if (data instanceof Response) throw new Error("expected loader data");

			return data.eventToCopy;
		};

		expect(await copyAs(outsiderId())).toBeUndefined();
		expect(await copyAs(staffId())).toBeDefined();
	});
});

describe("calendar new loader: editing an event of someone else", () => {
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

		const data = await calendarNewLoader({
			user: outsiderId(),
			url: calendarNewSearchParams.href(CALENDAR_NEW_PAGE, {
				eventId: tournament.eventId,
			}),
		});
		if (data instanceof Response) throw new Error("expected loader data");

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
