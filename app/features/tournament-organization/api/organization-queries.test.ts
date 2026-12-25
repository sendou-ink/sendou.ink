import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as CalendarEventFactory from "~/db/seed/factories/CalendarEventFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TrophyFactory from "~/db/seed/factories/TrophyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { readQuery } from "~/utils/Test";
import { seedOrgEventWithParticipants } from "../test-utils";
import { ESTABLISHED_ORG } from "../tournament-organization-constants";
import * as queries from "./organization-queries";

const users = UserFactory.pool();

const createOrg = () =>
	TournamentOrganizationFactory.create({ ownerId: users.id(1) });

describe("organizationStats", () => {
	beforeEach(async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 0, 15));
		await users.create(5);
	});

	afterEach(async () => {
		vi.useRealTimers();
	});

	test("throws when the user is not an org admin", async () => {
		const org = await createOrg();

		await expect(
			readQuery(() => queries.organizationStats(org.slug), { user: "regular" }),
		).rejects.toMatchObject({ status: 403 });
	});

	test("throws 404 for an archived organization", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: users.id(1) },
			{ isArchived: true },
		);

		await expect(
			readQuery(() => queries.organizationStats(org.slug), { user: "admin" }),
		).rejects.toMatchObject({ status: 404 });
	});

	test("allows an org admin", async () => {
		const org = await createOrg();

		const data = await readQuery(() => queries.organizationStats(org.slug), {
			user: "admin",
		});

		expect(data.monthlyStats).toHaveLength(ESTABLISHED_ORG.MONTHS_CONSIDERED);
	});

	test("returns finished months most recent first, excluding the current month", async () => {
		const org = await createOrg();

		const data = await readQuery(() => queries.organizationStats(org.slug), {
			user: "admin",
		});

		// system time is Jan 2026: the most recent finished month is Dec 2025, the ongoing month is not included
		expect(data.monthlyStats.map((m) => m.month)).toEqual([
			"2025-12",
			"2025-11",
			"2025-10",
			"2025-09",
			"2025-08",
			"2025-07",
		]);
	});

	test("counts participants per month and averages over the considered months", async () => {
		const org = await createOrg();

		// 3 participants in December 2025 (a finished month)
		await seedOrgEventWithParticipants({
			organizationId: org.id,
			startTime: dateToDatabaseTimestamp(new Date(2025, 11, 10)),
			participantUserIds: [users.id(1), users.id(2), users.id(3)],
		});
		// an event in the current month is ignored
		await seedOrgEventWithParticipants({
			organizationId: org.id,
			startTime: dateToDatabaseTimestamp(new Date(2026, 0, 5)),
			participantUserIds: users.ids(),
		});

		const data = await readQuery(() => queries.organizationStats(org.slug), {
			user: "admin",
		});

		expect(data.monthlyStats[0]).toEqual({ month: "2025-12", count: 3 });
		expect(data.averageMonthlyParticipants).toBeCloseTo(
			3 / ESTABLISHED_ORG.MONTHS_CONSIDERED,
		);
	});
});

describe("organizationDetails: the banned users", () => {
	const orgAdminId = () => users.id(1);
	const orgMemberId = () => users.id(2);
	const bannedUserId = () => users.id(3);

	beforeEach(async () => {
		await users.create(4);
	});

	const createOrgWithBan = (options: { isArchived?: boolean } = {}) =>
		TournamentOrganizationFactory.create(
			{ ownerId: orgAdminId() },
			{
				members: [{ userId: orgMemberId(), role: "MEMBER" }],
				bannedUserIds: [bannedUserId()],
				...options,
			},
		);

	test("lists the banned users for an admin of the organization", async () => {
		const org = await createOrgWithBan();

		const details = await readQuery(
			() => queries.organizationDetails(org.slug),
			{ user: orgAdminId() },
		);

		expect(bannedUsersOf(details)?.map((bannedUser) => bannedUser.id)).toEqual([
			bannedUserId(),
		]);
	});

	test.each([
		{ why: "a member of the organization", user: () => orgMemberId() },
		{ why: "a user outside it", user: () => users.id(4) },
		{ why: "a logged out visitor", user: () => undefined },
	])("returns null for $why", async ({ user }) => {
		const org = await createOrgWithBan();

		const details = await readQuery(
			() => queries.organizationDetails(org.slug),
			{ user: user() },
		);

		expect(bannedUsersOf(details)).toBeNull();
	});

	test("returns null for an archived organization", async () => {
		const org = await createOrgWithBan({ isArchived: true });

		const details = await readQuery(
			() => queries.organizationDetails(org.slug),
			{ user: orgAdminId() },
		);

		expect(bannedUsersOf(details)).toBeNull();
	});
});

describe("organizationSeries", () => {
	const NO_SERIES = { series: null, source: null };
	const SEARCH_PARAMS = { ...NO_SERIES, month: null, year: null, page: 1 };

	beforeEach(async () => {
		await users.create(2);
	});

	const createOrgWithSeries = async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: users.id(1) },
			{
				series: [
					{ name: "Teacup", description: null, showLeaderboard: true },
					{ name: "Mug Masters", description: null, showLeaderboard: true },
				],
			},
		);
		for (const name of ["Teacup #1", "Teacup #2", "Mug Masters #1"]) {
			await CalendarEventFactory.create({
				authorId: users.id(1),
				organizationId: org.id,
				name,
				startTimes: [dateToDatabaseTimestamp(new Date(2025, 11, 10))],
			});
		}

		return org;
	};

	test("finds the series by the name of one of its events, its events with it", async () => {
		const org = await createOrgWithSeries();
		const source = "Teacup #7";

		const series = await readQuery(() =>
			queries.organizationSeries(org.slug, { ...NO_SERIES, source }),
		);
		const events = await readQuery(() =>
			queries.organizationEvents(org.slug, { ...SEARCH_PARAMS, source }),
		);

		expect(series).toMatchObject({ name: "Teacup", eventsCount: 2 });
		expect(events?.events.map((event) => event.name).sort()).toEqual([
			"Teacup #1",
			"Teacup #2",
		]);
	});

	test.each([
		{ why: "none is picked", picked: NO_SERIES },
		{
			why: "the event belongs to none",
			picked: { ...NO_SERIES, source: "Plate Open" },
		},
		{
			why: "the organization has no such series",
			picked: { ...NO_SERIES, series: 999 },
		},
	])("returns null when $why", async ({ picked }) => {
		const org = await createOrgWithSeries();

		expect(
			await readQuery(() => queries.organizationSeries(org.slug, picked)),
		).toBeNull();
	});
});

describe("organizationDetails", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("tells whether the organization has trophies, organizationTrophies which", async () => {
		const org = await createOrg();
		const details = () =>
			readQuery(() => queries.organizationDetails(org.slug));
		expect(await details()).toMatchObject({ hasTrophies: false });

		const trophy = await TrophyFactory.create({ organizationId: org.id });

		expect(await details()).toMatchObject({ hasTrophies: true });
		const trophies = await readQuery(() =>
			queries.organizationTrophies(org.slug),
		);
		expect(trophies.map(({ id }) => id)).toEqual([trophy.id]);
	});
});

function bannedUsersOf(
	details: Awaited<ReturnType<typeof queries.organizationDetails>>,
) {
	return details.isArchived ? null : details.bannedUsers;
}
