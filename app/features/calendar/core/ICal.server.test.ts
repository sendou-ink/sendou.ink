import { describe, expect, test } from "vitest";
import type { SidebarEvent } from "~/features/calendar/core/UserEvents.server";
import type { CalendarEvent } from "../calendar-types";
import * as ICal from "./ICal.server";

const STARTS_AT = Temporal.Instant.from("2027-01-15T08:00Z");

describe("ICal.feed", () => {
	test("gives each day of a multi-day event its own UID", () => {
		const saturday = makeCalendarEvent({
			at: Temporal.Instant.from("2026-10-24T16:00Z"),
		});
		const sunday = makeCalendarEvent({
			at: Temporal.Instant.from("2026-10-25T16:00Z"),
		});

		const ical = ICal.feed({
			productId: "test",
			events: [saturday, sunday].map(ICal.fromCalendarEvent),
		});

		const uids = [...ical!.matchAll(/^UID:(.+)$/gm)].map((match) => match[1]);
		expect(uids).toHaveLength(2);
		expect(new Set(uids).size).toBe(2);
	});

	test("builds a named calendar even with no events", () => {
		const ical = ICal.feed({
			productId: "test",
			name: "sendou.ink events",
			events: [],
		});

		expect(ical).toContain("X-WR-CALNAME:sendou.ink events");
		expect(ical).not.toContain("BEGIN:VEVENT");
	});

	test("links the event's page with an absolute URL", () => {
		const ical = ICal.feed({
			productId: "test",
			events: [
				ICal.fromSidebarEvent(
					makeSidebarEvent({ type: "scrim", url: "/scrims/5" }),
				),
			],
		});

		expect(ical).toMatch(/^URL:https?:\/\/.+\/scrims\/5\r?$/m);
	});
});

describe("ICal.fromSidebarEvent", () => {
	test("uses the event's own end when it has one", () => {
		const event = ICal.fromSidebarEvent(
			makeSidebarEvent({
				type: "teamEvent",
				startsAt: STARTS_AT,
				endsAt: STARTS_AT.add({ minutes: 30 }),
			}),
		);

		expect(event.startsAt.until(event.endsAt).total("minutes")).toBe(30);
	});

	test("gives an event without an end a length by its type", () => {
		const event = ICal.fromSidebarEvent(
			makeSidebarEvent({ type: "leagueMatch", startsAt: STARTS_AT }),
		);

		expect(event.startsAt).toEqual(STARTS_AT);
		expect(event.startsAt.until(event.endsAt).total("minutes")).toBe(60);
	});

	test("titles a scrim by its opponent", () => {
		const event = ICal.fromSidebarEvent(
			makeSidebarEvent({ type: "scrim", name: "Team Olive" }),
		);

		expect(event.title).toBe("Scrim vs. Team Olive");
	});

	test("links a tournament's page that is right whatever its status", () => {
		const event = ICal.fromSidebarEvent(
			makeSidebarEvent({ type: "tournament", id: 5, url: "/to/5/info" }),
		);

		expect(event.url).toBe("/to/5");
	});

	test("events of different types with the same id get different UIDs", () => {
		const scrim = ICal.fromSidebarEvent(
			makeSidebarEvent({ type: "scrim", id: 1 }),
		);
		const tournament = ICal.fromSidebarEvent(
			makeSidebarEvent({ type: "tournament", id: 1 }),
		);

		expect(scrim.uid).not.toBe(tournament.uid);
	});
});

describe("ICal.fromCalendarEvent", () => {
	test("lasts three hours from the day's start", () => {
		const at = Temporal.Instant.from("2026-10-24T16:00Z");

		const event = ICal.fromCalendarEvent(makeCalendarEvent({ at }));

		expect(event.startsAt).toEqual(at);
		expect(event.endsAt).toEqual(Temporal.Instant.from("2026-10-24T19:00Z"));
	});

	test("categorizes the event by its tags", () => {
		const event = ICal.fromCalendarEvent(
			makeCalendarEvent({ tags: ["SPECIAL", "LAN"] }),
		);

		expect(event.categories).toEqual(["SPECIAL", "LAN"]);
	});

	test("keeps the event's name and page", () => {
		const event = ICal.fromCalendarEvent(
			makeCalendarEvent({ name: "In The Zone", url: "/calendar/5" }),
		);

		expect(event.title).toBe("In The Zone");
		expect(event.url).toBe("/calendar/5");
	});
});

function makeSidebarEvent(overrides: Partial<SidebarEvent> = {}): SidebarEvent {
	return {
		id: 1,
		name: "In The Zone",
		url: "/to/1",
		logoUrl: null,
		user: null,
		startsAt: STARTS_AT,
		type: "tournament",
		...overrides,
	};
}

function makeCalendarEvent(
	overrides: Partial<CalendarEvent> = {},
): CalendarEvent {
	return {
		at: Temporal.Now.instant(),
		id: 1,
		isRanked: null,
		tier: null,
		tentativeTier: null,
		tags: [],
		modes: ["SZ"],
		teamsCount: 2,
		membersCount: 8,
		minMembersPerTeam: 4,
		organization: null,
		authorId: 1,
		type: "calendar",
		tournamentId: null,
		normalizedTeamCount: 0,
		badges: [],
		trophyId: null,
		venue: null,
		logoUrl: null,
		name: "Two Day Cup",
		url: "/to/1",
		...overrides,
	};
}
