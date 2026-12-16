import { describe, expect, test } from "vitest";
import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import * as PlanEncoding from "~/features/map-planner/core/PlanEncoding";
import { planOf, typicalPlan } from "~/features/map-planner/tests/fixtures";
import { MAP_NOTE } from "../map-notes-constants";
import * as MapNote from "./MapNote";

const OTHER_MAP = { stageId: 3, mode: "TC" } as const;

const twoTabs = () => planOf(typicalPlan(), PlanDocument.empty(OTHER_MAP));

describe("MapNote.draftsOf", () => {
	test("makes every tab a plan of its own, in tab order", () => {
		const plan = twoTabs();

		const drafts = MapNote.draftsOf(plan, {});

		expect(drafts.map((draft) => MapNote.tabOf(draft.plan))).toEqual(plan.tabs);
	});

	test.each([
		{
			why: "text written for the tab",
			text: "push left",
			expected: "push left",
		},
		{
			why: "surrounding whitespace",
			text: "  push left\n",
			expected: "push left",
		},
		{ why: "only whitespace", text: " \n ", expected: null },
	])("$why", ({ text, expected }) => {
		const drafts = MapNote.draftsOf(twoTabs(), { tab00002: text });

		expect(drafts.map((draft) => draft.text)).toEqual([null, expected]);
	});
});

describe("MapNote.fits", () => {
	const [draft] = MapNote.draftsOf(planOf(typicalPlan()), {});

	test.each([
		{
			why: "a typical plan with a text",
			change: { text: "push left" },
			expected: true,
		},
		{
			why: "a text past the limit",
			change: { text: "a".repeat(MAP_NOTE.TEXT_MAX_LENGTH + 1) },
			expected: false,
		},
		{
			why: "a plan past the limit",
			change: { plan: "a".repeat(MAP_NOTE.PLAN_MAX_LENGTH + 1) },
			expected: false,
		},
	])("$why", ({ change, expected }) => {
		expect(MapNote.fits({ ...draft, ...change })).toBe(expected);
	});
});

describe("MapNote.contentOf", () => {
	test("reads what the note is found by off the tab's board", () => {
		const plan = planOf(typicalPlan());
		plan.tabs[0].name = "Retake";
		const [draft] = MapNote.draftsOf(plan, { tab00001: "push left" });

		expect(MapNote.contentOf(draft)).toEqual({
			stageId: 9,
			mode: "SZ",
			weapons: [
				[40, 1010, 2070, 7010],
				[210, 310, 4020, 8000],
			],
			title: "Retake",
			text: "push left",
			plan: draft.plan,
		});
	});

	test("an unnamed tab without players has no title or weapons", () => {
		const [draft] = MapNote.draftsOf(planOf(PlanDocument.empty(OTHER_MAP)), {});

		expect(MapNote.contentOf(draft)).toMatchObject({
			...OTHER_MAP,
			weapons: [[], []],
			title: null,
			text: null,
		});
	});

	test("encodes the plan anew, dropping what isn't part of a plan", () => {
		const [draft] = MapNote.draftsOf(planOf(typicalPlan()), {});
		const padded = JSON.stringify({ ...JSON.parse(draft.plan), extra: "x" });

		expect(MapNote.contentOf({ ...draft, plan: padded })?.plan).toBe(
			draft.plan,
		);
	});

	test.each([
		{ why: "not JSON", plan: "plan" },
		{ why: "not a plan", plan: JSON.stringify({ v: 2, t: [] }) },
		{ why: "a plan of two tabs", plan: PlanEncoding.encode(twoTabs()) },
		{
			why: "a tab on a blank map",
			plan: PlanEncoding.encode(planOf({ ...typicalPlan(), stageId: null })),
		},
	])("nothing for $why", ({ plan }) => {
		expect(MapNote.contentOf({ plan, text: null })).toBeNull();
	});
});

describe("MapNote.planOf", () => {
	test("joins the note's tabs back into the plan they were saved from", () => {
		const plan = twoTabs();
		const plans = MapNote.draftsOf(plan, {}).map((draft) => draft.plan);

		expect(MapNote.planOf(plans)).toEqual(plan);
	});

	test("leaves out a tab it can't read", () => {
		const plan = twoTabs();
		const [first] = MapNote.draftsOf(plan, {});

		expect(MapNote.planOf([first.plan, "plan"])).toEqual({
			tabs: [plan.tabs[0]],
		});
	});

	test("nothing when no tab can be read", () => {
		expect(MapNote.planOf(["plan"])).toBeNull();
	});
});
