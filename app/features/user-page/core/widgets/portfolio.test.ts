import * as v from "valibot";
import { describe, expect, test } from "vitest";
import {
	ALL_WIDGETS,
	DEFAULT_WIDGETS,
	trophySettingsWithReplacedIds,
	widgetsAvailableTo,
	withTrophyWidget,
} from "./portfolio";
import type { StoredWidget } from "./types";

const MAIN_WIDGETS: StoredWidget[] = [
	{ id: "weapon-pool", settings: { weaponPool: [] } },
	{
		id: "trophies-owned",
		settings: { favoriteTrophyIds: [], hiddenTrophyIds: [] },
	},
	{ id: "badges-owned", settings: { favoriteBadgeIds: [] } },
	{ id: "badges-authored" },
	{ id: "badges-managed" },
	{ id: "builds" },
	{ id: "videos" },
];

const SIDE_WIDGETS: StoredWidget[] = [
	{ id: "teams" },
	{ id: "friends" },
	{ id: "organizations" },
	{ id: "join-date" },
	{ id: "peak-sp" },
	{ id: "peak-xp" },
	{ id: "commissions" },
	{ id: "social-links" },
];

const idsOf = (widgets: StoredWidget[]) => widgets.map((widget) => widget.id);

describe("widgetsAvailableTo", () => {
	test("keeps widgets that fit in both slots", () => {
		const widgets = [...MAIN_WIDGETS.slice(0, 4), ...SIDE_WIDGETS.slice(0, 5)];

		expect(widgetsAvailableTo(widgets, false)).toEqual(widgets);
	});

	test("drops main widgets over the limit keeping the first ones", () => {
		expect(idsOf(widgetsAvailableTo(MAIN_WIDGETS, false))).toEqual([
			"weapon-pool",
			"trophies-owned",
			"badges-owned",
			"badges-authored",
		]);
	});

	test("drops side widgets over the limit keeping the first ones", () => {
		expect(idsOf(widgetsAvailableTo(SIDE_WIDGETS, false))).toEqual([
			"teams",
			"friends",
			"organizations",
			"join-date",
			"peak-sp",
		]);
	});

	test("allows supporters more widgets per slot", () => {
		expect(widgetsAvailableTo(MAIN_WIDGETS, true)).toHaveLength(6);
		expect(widgetsAvailableTo(SIDE_WIDGETS, true)).toHaveLength(7);
	});

	test("drops supporter only widgets from a non supporter", () => {
		const widgets: StoredWidget[] = [
			{ id: "join-date" },
			{ id: "patron-since" },
			{ id: "links", settings: { links: [] } },
			{ id: "teams" },
		];

		expect(idsOf(widgetsAvailableTo(widgets, false))).toEqual([
			"join-date",
			"teams",
		]);
	});

	test("keeps supporter only widgets for a supporter", () => {
		const widgets: StoredWidget[] = [{ id: "patron-since" }];

		expect(widgetsAvailableTo(widgets, true)).toEqual(widgets);
	});

	test("dropped supporter only widgets do not take up a slot", () => {
		const widgets: StoredWidget[] = [
			{ id: "patron-since" },
			...SIDE_WIDGETS.slice(0, 5),
		];

		expect(idsOf(widgetsAvailableTo(widgets, false))).toEqual(
			idsOf(SIDE_WIDGETS.slice(0, 5)),
		);
	});

	test("keeps the whole default layout for a non supporter", () => {
		expect(widgetsAvailableTo(DEFAULT_WIDGETS, false)).toEqual(DEFAULT_WIDGETS);
	});

	test("keeps widgets of an unknown id", () => {
		const widgets = [{ id: "removed-widget" } as unknown as StoredWidget];

		expect(widgetsAvailableTo(widgets, false)).toEqual(widgets);
	});
});

describe("withTrophyWidget", () => {
	const BIO: StoredWidget = { id: "bio", settings: { bio: null } };
	const BADGES: StoredWidget = {
		id: "badges-owned",
		settings: { favoriteBadgeIds: [] },
	};
	const FULL_MAIN_SLOT: StoredWidget[] = [
		BIO,
		BADGES,
		{ id: "builds" },
		{ id: "videos" },
	];

	test.each([
		{
			why: "right above the badge widget",
			widgets: [MAIN_WIDGETS[0], { id: "teams" }, BADGES, BIO],
			expected: [
				"weapon-pool",
				"teams",
				"trophies-owned",
				"badges-owned",
				"bio",
			],
		},
		{
			why: "after the last main widget without a badge widget",
			widgets: [MAIN_WIDGETS[0], BIO, { id: "teams" }, { id: "join-date" }],
			expected: ["weapon-pool", "bio", "trophies-owned", "teams", "join-date"],
		},
		{
			why: "first in a layout of side widgets only",
			widgets: [{ id: "teams" }, { id: "join-date" }],
			expected: ["trophies-owned", "teams", "join-date"],
		},
	] satisfies Array<{
		why: string;
		widgets: StoredWidget[];
		expected: string[];
	}>)("adds the trophy widget $why", ({ widgets, expected }) => {
		expect(idsOf(withTrophyWidget(widgets, false)!)).toEqual(expected);
	});

	test("adds it with empty settings", () => {
		expect(withTrophyWidget([BIO], false)?.[1]).toEqual({
			id: "trophies-owned",
			settings: { favoriteTrophyIds: [], hiddenTrophyIds: [] },
		});
	});

	test("adds nothing when the trophy widget is already there", () => {
		expect(withTrophyWidget(MAIN_WIDGETS.slice(0, 3), false)).toBe(null);
	});

	test("adds nothing when the main slot is full", () => {
		expect(withTrophyWidget(FULL_MAIN_SLOT, false)).toBe(null);
	});

	test("counts a supporter's larger main slot", () => {
		expect(idsOf(withTrophyWidget(FULL_MAIN_SLOT, true)!)).toEqual([
			"bio",
			"trophies-owned",
			"badges-owned",
			"builds",
			"videos",
		]);
	});
});

describe("trophySettingsWithReplacedIds", () => {
	const replacements = new Map([
		[1, 2],
		[3, 4],
	]);

	test.each([
		{
			why: "replaces favorite ids in place",
			settings: { favoriteTrophyIds: [5, 1, 6], hiddenTrophyIds: [] },
			expected: { favoriteTrophyIds: [5, 2, 6], hiddenTrophyIds: [] },
		},
		{
			why: "replaces hidden ids",
			settings: { favoriteTrophyIds: [], hiddenTrophyIds: [3] },
			expected: { favoriteTrophyIds: [], hiddenTrophyIds: [4] },
		},
		{
			why: "keeps an id only once when the new one was already listed",
			settings: { favoriteTrophyIds: [2, 1], hiddenTrophyIds: [] },
			expected: { favoriteTrophyIds: [2], hiddenTrophyIds: [] },
		},
	])("$why", ({ settings, expected }) => {
		expect(trophySettingsWithReplacedIds(settings, replacements)).toEqual(
			expected,
		);
	});

	test("returns null when no listed id was replaced", () => {
		expect(
			trophySettingsWithReplacedIds(
				{ favoriteTrophyIds: [5], hiddenTrophyIds: [6] },
				replacements,
			),
		).toBe(null);
	});
});

/** Nothing to save before the user has filled them in. */
const WIDGETS_NEEDING_INPUT = ["links", "tier-list", "countdown", "markdown"];

describe("defaultSettings", () => {
	const widgetsWithSettings = Object.values(ALL_WIDGETS)
		.flat()
		.flatMap((widget) => ("defaultSettings" in widget ? [widget] : []))
		.filter((widget) => !WIDGETS_NEEDING_INPUT.includes(widget.id));

	test.each(widgetsWithSettings)(
		"of $id pass its own schema",
		({ schema, defaultSettings }) => {
			expect(v.safeParse(schema, defaultSettings).issues).toBeUndefined();
		},
	);
});
