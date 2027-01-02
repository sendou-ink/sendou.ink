import { describe, expect, test, vi } from "vitest";
import type {
	CalendarEvent as CalendarEventType,
	CalendarFilters,
} from "../calendar-types";
import * as CalendarEvent from "./CalendarEvent";

const AT = Temporal.Instant.from("2026-10-24T16:00Z");

function makeEvent(
	overrides: Partial<CalendarEventType> = {},
): CalendarEventType {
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
		name: "",
		url: "",
		...overrides,
	};
}

describe("CalendarEvent.applyFilters", () => {
	test("returns all events as shown with default filters", () => {
		const events = [
			{
				at: AT,
				events: [makeEvent({ id: 1 }), makeEvent({ id: 2 })],
			},
		];
		const result = CalendarEvent.applyFilters(
			events,
			CalendarEvent.defaultFilters(),
		);
		expect(result[0].events.shown).toHaveLength(2);
		expect(result[0].events.hidden).toHaveLength(0);
	});

	test("filters by isRanked", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, isRanked: true }),
					makeEvent({ id: 2, isRanked: false }),
					makeEvent({ id: 3, isRanked: null }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			isRanked: true,
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown).toHaveLength(1);
		expect(result[0].events.shown[0].id).toBe(1);
		expect(result[0].events.hidden).toHaveLength(2);
	});

	test("filters by hasTrophy", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, trophyId: 5 }),
					makeEvent({ id: 2, trophyId: null }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			hasTrophy: true,
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((event) => event.id)).toEqual([1]);
		expect(result[0].events.hidden.map((event) => event.id)).toEqual([2]);
	});

	test.each([
		{ why: "included", key: "tagsIncluded", shown: [1], hidden: [2] },
		{ why: "excluded", key: "tagsExcluded", shown: [2], hidden: [1] },
	] as const)(
		"a venue counts as the LAN tag when $why",
		({ key, shown, hidden }) => {
			const events = [
				{
					at: AT,
					events: [
						makeEvent({
							id: 1,
							venue: {
								city: "Austin",
								countryCode: "US",
							},
						}),
						makeEvent({ id: 2 }),
					],
				},
			];
			const filters: CalendarFilters = {
				...CalendarEvent.defaultFilters(),
				[key]: ["LAN"],
			};
			const result = CalendarEvent.applyFilters(events, filters);
			expect(result[0].events.shown.map((event) => event.id)).toEqual(shown);
			expect(result[0].events.hidden.map((event) => event.id)).toEqual(hidden);
		},
	);

	test("filters by tagsIncluded", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, tags: ["MONEY", "ART"] }),
					makeEvent({ id: 2, tags: ["LOW"] }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			tagsIncluded: ["MONEY"],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown).toHaveLength(1);
		expect(result[0].events.shown[0].id).toBe(1);
	});

	test("filters by tagsExcluded", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, tags: ["MONEY"] }),
					makeEvent({ id: 2, tags: ["ART"] }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			tagsExcluded: ["MONEY"],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown).toHaveLength(1);
		expect(result[0].events.shown[0].id).toBe(2);
	});

	test("filters by games", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, tags: ["S1"] }),
					makeEvent({ id: 2, tags: ["S2"] }),
					makeEvent({ id: 3, tags: [] }), // S3
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			games: ["S1"],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown).toHaveLength(1);
		expect(result[0].events.shown[0].id).toBe(1);
	});

	test("filters by preferredVersus", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, tags: ["ONES"] }),
					makeEvent({ id: 2, tags: ["DUOS"] }),
					makeEvent({ id: 3, tags: ["TRIOS"] }),
					makeEvent({ id: 4, tags: [] }), // 4v4
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			preferredVersus: ["1v1", "2v2"],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([1, 2]);
	});

	test("filters by preferredVersus using a tournament's team size when it has no versus tag", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, tags: [], minMembersPerTeam: 2 }),
					makeEvent({ id: 2, tags: [], minMembersPerTeam: 4 }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			preferredVersus: ["2v2"],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([1]);
	});

	test("filters by modes (not exact)", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, modes: ["SZ"] }),
					makeEvent({ id: 2, modes: ["TC"] }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			modes: ["SZ"],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([1]);
	});

	test("filters by modes (exact)", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, modes: ["SZ", "TC"] }),
					makeEvent({ id: 2, modes: ["SZ"] }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			modes: ["SZ"],
			modesExact: true,
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([2]);
	});

	test("filters by minTeamCount", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, teamsCount: 2 }),
					makeEvent({ id: 2, teamsCount: 4 }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			minTeamCount: 3,
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([2]);
	});

	test("filters by tier range, taking the tentative tier into account", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, tier: 1 }),
					makeEvent({ id: 2, tier: 3 }),
					makeEvent({ id: 3, tentativeTier: 4 }),
					makeEvent({ id: 4, tier: 6 }),
					makeEvent({ id: 5, tentativeTier: 8 }),
					makeEvent({ id: 6 }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			minTier: 2,
			maxTier: 6,
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([2, 3, 4]);
	});

	test("shows untiered events when the tier range is at its default", () => {
		const events = [
			{
				at: AT,
				events: [makeEvent({ id: 1 }), makeEvent({ id: 2, tier: 5 })],
			},
		];
		const result = CalendarEvent.applyFilters(
			events,
			CalendarEvent.defaultFilters(),
		);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([1, 2]);
	});

	test("filters by orgsIncluded", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, organization: { name: "OrgA" } as any }),
					makeEvent({ id: 2, organization: { name: "OrgB" } as any }),
					makeEvent({ id: 3, organization: undefined }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			orgsIncluded: ["OrgA"],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([1]);
	});

	test("filters by orgsExcluded", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, organization: { name: "OrgA" } as any }),
					makeEvent({ id: 2, organization: { name: "OrgB" } as any }),
					makeEvent({ id: 3, organization: undefined }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			orgsExcluded: ["OrgA"],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([2, 3]);
	});

	test("filters by authorIdsExcluded", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, authorId: 1 }),
					makeEvent({ id: 2, authorId: 2 }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			authorIdsExcluded: [1],
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([2]);
	});

	test("filters by combining two different filters", () => {
		const events = [
			{
				at: AT,
				events: [
					makeEvent({ id: 1, tags: ["MONEY"], isRanked: true }),
					makeEvent({ id: 2, tags: ["LOW"], isRanked: false }),
					makeEvent({ id: 3, tags: ["MONEY"], isRanked: false }),
				],
			},
		];
		const filters: CalendarFilters = {
			...CalendarEvent.defaultFilters(),
			tagsIncluded: ["MONEY"],
			isRanked: true,
		};
		const result = CalendarEvent.applyFilters(events, filters);
		expect(result[0].events.shown.map((e) => e.id)).toEqual([1]);
	});
});

describe("CalendarEvent.FILTERS_KEYS", () => {
	test("lists every filter the defaults have", () => {
		expect(new Set(CalendarEvent.FILTERS_KEYS)).toEqual(
			new Set(Object.keys(CalendarEvent.defaultFilters())),
		);
	});
});

describe("CalendarEvent.isVersusTag", () => {
	test.each([
		["ONES", true],
		["DUOS", true],
		["TRIOS", true],
		["SPECIAL", false],
		["LAN", false],
	] as const)("%s → %s", (tag, expected) => {
		expect(CalendarEvent.isVersusTag(tag)).toBe(expected);
	});
});

describe("CalendarEvent.isDerivedTag", () => {
	test.each([
		["LEAGUE", true],
		["LAN", true],
		["SPECIAL", false],
		["DUOS", false],
	] as const)("%s → %s", (tag, expected) => {
		expect(CalendarEvent.isDerivedTag(tag)).toBe(expected);
	});
});

describe("CalendarEvent.PICKABLE_TAGS", () => {
	test("leaves out the derived tags", () => {
		expect(CalendarEvent.PICKABLE_TAGS).not.toContain("LEAGUE");
		expect(CalendarEvent.PICKABLE_TAGS).not.toContain("LAN");
	});

	test("keeps the team size tags, which a calendar event is given by hand", () => {
		expect(CalendarEvent.PICKABLE_TAGS).toContain("DUOS");
	});
});

describe("CalendarEvent.versusTag", () => {
	test.each([
		[1, "ONES"],
		[2, "DUOS"],
		[3, "TRIOS"],
		[4, null],
	] as const)("%i members per team → %s", (minMembersPerTeam, expected) => {
		expect(CalendarEvent.versusTag(minMembersPerTeam)).toBe(expected);
	});
});

describe("CalendarEvent.defaultFilters", () => {
	test("hides nothing", () => {
		const event = makeEvent({ tags: ["SPECIAL"], isRanked: null });

		const [{ events }] = CalendarEvent.applyFilters(
			[{ at: AT, events: [event] }],
			CalendarEvent.defaultFilters(),
		);

		expect(events.hidden).toHaveLength(0);
	});

	test("returns a fresh copy each time, safe to mutate", () => {
		const filters = CalendarEvent.defaultFilters();
		filters.tagsIncluded.push("SPECIAL");

		expect(CalendarEvent.defaultFilters().tagsIncluded).toEqual([]);
	});
});

describe("CalendarEvent.isDefaultFilters", () => {
	test("is true for the defaults", () => {
		expect(CalendarEvent.isDefaultFilters(CalendarEvent.defaultFilters())).toBe(
			true,
		);
	});

	test.each<[string, Partial<CalendarFilters>]>([
		["a ranked only filter", { isRanked: true }],
		["an included tag", { tagsIncluded: ["SPECIAL"] }],
		["a minimum team count", { minTeamCount: 8 }],
	])("is false with %s", (_, changed) => {
		expect(
			CalendarEvent.isDefaultFilters({
				...CalendarEvent.defaultFilters(),
				...changed,
			}),
		).toBe(false);
	});
});

describe("CalendarEvent.compareByTeamCount", () => {
	test("sorts the biggest event first by its weighted team count", () => {
		const events = [
			makeEvent({ id: 1, normalizedTeamCount: 32 }),
			makeEvent({ id: 2, normalizedTeamCount: 64 }),
			makeEvent({ id: 3, normalizedTeamCount: 48 }),
		];

		expect(
			events.sort(CalendarEvent.compareByTeamCount).map((e) => e.id),
		).toEqual([2, 3, 1]);
	});
});

describe("CalendarEvent.earliestDate", () => {
	test("is the release of the first Splatoon", () => {
		expect(CalendarEvent.earliestDate().toString()).toBe(
			"2015-05-28T00:00:00Z",
		);
	});
});

describe("CalendarEvent.latestDate", () => {
	test("is a year from now", () => {
		vi.useFakeTimers({
			now: Temporal.Instant.from("2027-01-01T12:00:00Z").epochMilliseconds,
		});

		expect(CalendarEvent.latestDate().toString()).toBe("2028-01-01T12:00:00Z");

		vi.useRealTimers();
	});
});
