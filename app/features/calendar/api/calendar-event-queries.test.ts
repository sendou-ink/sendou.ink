import { beforeEach, describe, expect, test } from "vitest";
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

describe("eventForm", () => {
	beforeEach(async () => {
		await users.create(2);
		await UserFactory.grant(staffId(), { patronTier: 2 });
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
});
