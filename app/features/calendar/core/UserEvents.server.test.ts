import { beforeEach, describe, expect, test } from "vitest";
import * as SavedCalendarEventFactory from "~/db/seed/factories/SavedCalendarEventFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as UserEvents from "./UserEvents.server";

type ByCategory = Awaited<ReturnType<typeof UserEvents.byCategory>>;

const users = UserFactory.pool();
const viewerId = () => users.id(1);
const otherOrganizerId = () => users.id(2);

describe("UserEvents.byCategory", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	const inDays = (days: number) => [
		Temporal.Now.instant().add({ hours: 24 * days }),
	];

	const byCategoryOfViewer = () => {
		// the showcase tournaments are cached across requests
		ShowcaseTournaments.clearCachedTournaments();
		ShowcaseTournaments.clearParticipationInfoMap();

		return UserEvents.byCategory(viewerId());
	};

	test("lists a tournament the user registered to under registered", async () => {
		const tournament = await TournamentFactory.create({
			authorId: otherOrganizerId(),
			startTimes: inDays(3),
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [viewerId()],
		});

		const events = await byCategoryOfViewer();

		expect(events.registered.map((event) => event.id)).toEqual([tournament.id]);
		expect(events.hosting).toEqual([]);
	});

	test("lists a tournament the user created under hosting", async () => {
		const tournament = await TournamentFactory.create({
			authorId: viewerId(),
			startTimes: inDays(3),
		});

		const events = await byCategoryOfViewer();

		expect(events.hosting.map((event) => event.id)).toEqual([tournament.id]);
	});

	test("lists a saved tournament under saved", async () => {
		const tournament = await TournamentFactory.create({
			authorId: otherOrganizerId(),
			startTimes: inDays(3),
		});
		await SavedCalendarEventFactory.create({
			userId: viewerId(),
			tournamentId: tournament.id,
		});

		const events = await byCategoryOfViewer();

		expect(events.saved.map((event) => event.id)).toEqual([tournament.id]);
	});

	test("lists the tournaments of the user's organizations under organization", async () => {
		const organization = await TournamentOrganizationFactory.create({
			ownerId: viewerId(),
		});
		const tournament = await TournamentFactory.create({
			authorId: otherOrganizerId(),
			organizationId: organization.id,
			startTimes: inDays(3),
		});
		await TournamentFactory.create({
			authorId: otherOrganizerId(),
			startTimes: inDays(3),
		});

		const events = await byCategoryOfViewer();

		expect(events.organization.map((event) => event.id)).toEqual([
			tournament.id,
		]);
	});

	test("sorts each view soonest first", async () => {
		const later = await TournamentFactory.create({
			authorId: viewerId(),
			startTimes: inDays(5),
		});
		const sooner = await TournamentFactory.create({
			authorId: viewerId(),
			startTimes: inDays(2),
		});

		const events = await byCategoryOfViewer();

		expect(events.hosting.map((event) => event.id)).toEqual([
			sooner.id,
			later.id,
		]);
	});
});

describe("UserEvents.flatten", () => {
	const scrims = [
		makeEvent({ id: 1, type: "scrim", scrimStatus: "booked" }),
		makeEvent({ id: 2, type: "scrim", scrimStatus: "looking" }),
		makeEvent({ id: 3, type: "scrim", scrimStatus: "requestPending" }),
	];

	test("leaves out scrim posts not yet booked and organization tournaments", () => {
		const events = UserEvents.flatten(
			byCategory({ scrims, organization: [makeEvent({ id: 4 })] }),
			{ unbookedScrims: false },
		);

		expect(events.map((event) => event.id)).toEqual([1]);
	});

	test("keeps scrim posts not yet booked when asked to", () => {
		const events = UserEvents.flatten(byCategory({ scrims }), {
			unbookedScrims: true,
		});

		expect(events.map((event) => event.id)).toEqual([1, 2, 3]);
	});

	test("includes an event in several views once", () => {
		const tournament = makeEvent({ id: 1 });

		const events = UserEvents.flatten(
			byCategory({ registered: [tournament], saved: [tournament] }),
			{ unbookedScrims: false },
		);

		expect(events).toHaveLength(1);
	});

	test("keeps events of different types sharing an id", () => {
		const events = UserEvents.flatten(
			byCategory({
				registered: [makeEvent({ id: 1, type: "lobby" })],
				team: [makeEvent({ id: 1, type: "teamEvent" })],
			}),
			{ unbookedScrims: false },
		);

		expect(events).toHaveLength(2);
	});

	test("sorts by start time across views", () => {
		const events = UserEvents.flatten(
			byCategory({
				registered: [
					makeEvent({
						id: 1,
						startsAt: Temporal.Instant.fromEpochMilliseconds(300 * 1000),
					}),
				],
				hosting: [
					makeEvent({
						id: 2,
						startsAt: Temporal.Instant.fromEpochMilliseconds(100 * 1000),
					}),
				],
				team: [
					makeEvent({
						id: 3,
						type: "teamEvent",
						startsAt: Temporal.Instant.fromEpochMilliseconds(200 * 1000),
					}),
				],
			}),
			{ unbookedScrims: false },
		);

		expect(events.map((event) => event.id)).toEqual([2, 3, 1]);
	});
});

function byCategory(overrides: Partial<ByCategory>): ByCategory {
	return {
		registered: [],
		hosting: [],
		scrims: [],
		team: [],
		saved: [],
		organization: [],
		...overrides,
	};
}

function makeEvent(
	overrides: Partial<UserEvents.SidebarEvent> = {},
): UserEvents.SidebarEvent {
	return {
		id: 1,
		name: "Event",
		url: "/",
		logoUrl: null,
		user: null,
		startsAt: Temporal.Instant.fromEpochMilliseconds(100 * 1000),
		type: "tournament",
		...overrides,
	};
}
