import { describe, expect, test } from "vitest";
import { planOf, typicalPlan } from "../tests/fixtures";
import * as PlanDocument from "./PlanDocument";
import * as PlanTabs from "./PlanTabs";

const OTHER_MAP = { stageId: 3, mode: "TC" } as const;

const twoTabs = () => planOf(typicalPlan(), PlanDocument.empty(OTHER_MAP));

const fullPlan = () =>
	planOf(
		...Array.from({ length: PlanDocument.MAX_TABS }, () =>
			PlanDocument.empty(OTHER_MAP),
		),
	);

const newTab = (id: string): PlanDocument.PlanTab => ({
	id,
	name: "Retake",
	board: PlanDocument.empty(OTHER_MAP),
});

describe("PlanTabs.apply", () => {
	test.each<{ why: string; operation: PlanTabs.PlanTabsOperation }>([
		{
			why: "an edit of a tab's board",
			operation: {
				type: "editBoard",
				tab: "tab00002",
				operation: { type: "setInk", cells: [[5, 2]] },
			},
		},
		{
			why: "a tab added in the middle",
			operation: { type: "addTab", tab: newTab("new"), index: 1 },
		},
		{ why: "a tab removed", operation: { type: "removeTab", id: "tab00001" } },
		{
			why: "a tab renamed",
			operation: {
				type: "updateTab",
				id: "tab00002",
				patch: { name: "Retake" },
			},
		},
		{
			why: "every tab replaced",
			operation: { type: "setTabs", tabs: [newTab("a"), newTab("b")] },
		},
	])("changes the plan and is undone by its inverse: $why", ({ operation }) => {
		const applied = PlanTabs.apply(twoTabs(), operation);

		expect(applied.plan).not.toEqual(twoTabs());
		expect(PlanTabs.apply(applied.plan, applied.inverse!).plan).toEqual(
			twoTabs(),
		);
	});

	test("edits the board of the named tab only", () => {
		const { plan } = PlanTabs.apply(twoTabs(), {
			type: "editBoard",
			tab: "tab00002",
			operation: { type: "setInk", cells: [[5, 2]] },
		});

		expect(plan.tabs[0]).toEqual(twoTabs().tabs[0]);
		expect(plan.tabs[1].board.ink[5]).toBe(2);
	});

	test("adds a tab last unless told where", () => {
		const { plan } = PlanTabs.apply(twoTabs(), {
			type: "addTab",
			tab: newTab("new"),
		});

		expect(plan.tabs.map((tab) => tab.id)).toEqual([
			"tab00001",
			"tab00002",
			"new",
		]);
	});

	test.each<{
		why: string;
		plan: PlanDocument.Plan;
		operation: PlanTabs.PlanTabsOperation;
	}>([
		{
			why: "an edit of a tab that is gone",
			plan: twoTabs(),
			operation: {
				type: "editBoard",
				tab: "gone",
				operation: { type: "setInk", cells: [[5, 2]] },
			},
		},
		{
			why: "a board edit changing nothing",
			plan: twoTabs(),
			operation: {
				type: "editBoard",
				tab: "tab00001",
				operation: { type: "removeDrawing", id: "nope" },
			},
		},
		{
			why: "a tab more than a plan holds",
			plan: fullPlan(),
			operation: { type: "addTab", tab: newTab("new") },
		},
		{
			why: "a tab with the id of another",
			plan: twoTabs(),
			operation: { type: "addTab", tab: newTab("tab00001") },
		},
		{
			why: "removing the last tab",
			plan: planOf(typicalPlan()),
			operation: { type: "removeTab", id: "tab00001" },
		},
		{
			why: "removing a tab that is gone",
			plan: twoTabs(),
			operation: { type: "removeTab", id: "gone" },
		},
		{
			why: "the name a tab already has",
			plan: twoTabs(),
			operation: { type: "updateTab", id: "tab00001", patch: { name: "" } },
		},
		{
			why: "replacing the tabs with none",
			plan: twoTabs(),
			operation: { type: "setTabs", tabs: [] },
		},
		{
			why: "replacing the tabs with more than a plan holds",
			plan: twoTabs(),
			operation: {
				type: "setTabs",
				tabs: [...fullPlan().tabs, newTab("ninth")],
			},
		},
		{
			why: "replacing the tabs with the same ones",
			plan: twoTabs(),
			operation: { type: "setTabs", tabs: twoTabs().tabs },
		},
	])(
		"leaves the plan as it is, with no inverse: $why",
		({ plan, operation }) => {
			const applied = PlanTabs.apply(plan, operation);

			expect(applied.plan).toBe(plan);
			expect(applied.inverse).toBeNull();
		},
	);
});

describe("PlanTabs.addTab", () => {
	test("adds a copy of the source's board right after it", () => {
		const plan = twoTabs();

		const [operation] = PlanTabs.addTab(plan, "tab00001");
		const { plan: added } = PlanTabs.apply(plan, operation);

		expect(added.tabs.map((tab) => tab.id)).toEqual([
			"tab00001",
			added.tabs[1].id,
			"tab00002",
		]);
		expect(added.tabs[1].name).toBe("");
		expect(withoutIds(added.tabs[1].board)).toEqual(
			withoutIds(plan.tabs[0].board),
		);
	});

	test("gives the copy's markers and drawings ids of their own", () => {
		const plan = twoTabs();
		const source = plan.tabs[0].board;

		const [operation] = PlanTabs.addTab(plan, "tab00001");
		const copy = PlanTabs.apply(plan, operation).plan.tabs[1].board;

		const sourceIds = [...source.markers, ...source.drawings].map(
			(item) => item.id,
		);
		const copyIds = [...copy.markers, ...copy.drawings].map((item) => item.id);
		expect(new Set(copyIds).size).toBe(sourceIds.length);
		expect(copyIds.filter((id) => sourceIds.includes(id))).toEqual([]);
	});

	test("keeps the copy's arrows attached to the copy's own markers", () => {
		const plan = twoTabs();

		const [operation] = PlanTabs.addTab(plan, "tab00001");
		const copy = PlanTabs.apply(plan, operation).plan.tabs[1].board;

		const attachedArrows = copy.drawings.filter(
			(drawing) => drawing.type === "arrow" && drawing.toPiece,
		);
		expect(attachedArrows).toMatchObject([
			{
				fromPiece: { type: "player", slot: 0 },
				toPiece: { type: "marker", id: copy.markers[1].id },
			},
		]);
	});

	test.each([
		{ why: "a full plan", plan: fullPlan(), sourceId: "tab00001" },
		{ why: "a source that is gone", plan: twoTabs(), sourceId: "gone" },
	])("is nothing for $why", ({ plan, sourceId }) => {
		expect(PlanTabs.addTab(plan, sourceId)).toEqual([]);
	});
});

describe("PlanTabs.removeTab", () => {
	test("removes the tab", () => {
		expect(PlanTabs.removeTab(twoTabs(), "tab00002")).toEqual([
			{ type: "removeTab", id: "tab00002" },
		]);
	});

	test.each([
		{ why: "the last tab left", plan: planOf(typicalPlan()), id: "tab00001" },
		{ why: "a tab that is gone", plan: twoTabs(), id: "gone" },
	])("is nothing for $why", ({ plan, id }) => {
		expect(PlanTabs.removeTab(plan, id)).toEqual([]);
	});
});

describe("PlanTabs.renameTab", () => {
	test.each([
		{ why: "a name", typed: "Retake", name: "Retake" },
		{ why: "spaces around it", typed: "  Retake ", name: "Retake" },
		{
			why: "a name too long",
			typed: "x".repeat(40),
			name: "x".repeat(PlanDocument.TAB_NAME_MAX_LENGTH),
		},
	])("names the tab: $why", ({ typed, name }) => {
		expect(PlanTabs.renameTab(twoTabs(), "tab00001", typed)).toEqual([
			{ type: "updateTab", id: "tab00001", patch: { name } },
		]);
	});

	test.each([
		{ why: "the name it has", id: "tab00001", typed: " " },
		{ why: "a tab that is gone", id: "gone", typed: "Retake" },
	])("is nothing for $why", ({ id, typed }) => {
		expect(PlanTabs.renameTab(twoTabs(), id, typed)).toEqual([]);
	});
});

describe("PlanTabs.replacePlan", () => {
	test("turns the plan into the other one", () => {
		const next = planOf(PlanDocument.empty(OTHER_MAP));

		const [operation] = PlanTabs.replacePlan(twoTabs(), next);

		expect(PlanTabs.apply(twoTabs(), operation).plan).toEqual(next);
	});

	test("is nothing for the same plan", () => {
		expect(PlanTabs.replacePlan(twoTabs(), twoTabs())).toEqual([]);
	});
});

describe("PlanTabs.adjacentTabId", () => {
	const plan = planOf(typicalPlan(), typicalPlan(), typicalPlan());

	test.each([
		{ why: "the next tab", from: "tab00001", step: 1, to: "tab00002" },
		{ why: "the previous tab", from: "tab00002", step: -1, to: "tab00001" },
		{
			why: "the first after the last",
			from: "tab00003",
			step: 1,
			to: "tab00001",
		},
		{
			why: "the last before the first",
			from: "tab00001",
			step: -1,
			to: "tab00003",
		},
	])("is $why", ({ from, step, to }) => {
		expect(PlanTabs.adjacentTabId(plan, from, step)).toBe(to);
	});

	test("is the only tab of a plan with one", () => {
		expect(PlanTabs.adjacentTabId(planOf(typicalPlan()), "tab00001", 1)).toBe(
			"tab00001",
		);
	});
});

function withoutIds(board: PlanDocument.PlanDocument) {
	return {
		...board,
		markers: board.markers.map(({ id: _, ...marker }) => marker),
		drawings: board.drawings.map(({ id: _, ...drawing }) =>
			"toPiece" in drawing && drawing.toPiece?.type === "marker"
				? { ...drawing, toPiece: { ...drawing.toPiece, id: undefined } }
				: drawing,
		),
	};
}
