import { describe, expect, test, vi } from "vitest";
import { planOf, typicalPlan } from "../tests/fixtures";
import type { Point } from "./PlanDocument";
import * as PlanDocument from "./PlanDocument";
import * as PlanEditor from "./PlanEditor";
import type { PlanOperation } from "./PlanOperation";
import * as PlanTabs from "./PlanTabs";

const moveFirstPlayer = (position: Point): PlanOperation => ({
	type: "updatePlayer",
	slot: 0,
	patch: { position },
});

describe("PlanEditor.create", () => {
	test("undoes and redoes one apply at a time", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(moveFirstPlayer([1, 1]));
		editor.apply(moveFirstPlayer([2, 2]));
		editor.undo();

		expect(editor.getDocument().slots[0]?.position).toEqual([1, 1]);

		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
		expect(editor.canUndo()).toBe(false);

		editor.redo();
		editor.redo();

		expect(editor.getDocument().slots[0]?.position).toEqual([2, 2]);
		expect(editor.canRedo()).toBe(false);
	});

	test("undoes the operations of one apply together", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply([
			{ type: "removeDrawing", id: "stroke00" },
			{ type: "removeDrawing", id: "stroke01" },
			{ type: "setPlayer", slot: 7, player: null },
		]);
		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
	});

	test("undoes everything applied in a group as one step", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.beginGroup();
		editor.apply(moveFirstPlayer([1, 1]));
		editor.beginGroup();
		editor.apply({ type: "setInk", cells: [[10, 1]] });
		editor.endGroup();
		editor.apply(moveFirstPlayer([2, 2]));
		editor.endGroup();
		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
		expect(editor.canUndo()).toBe(false);

		editor.redo();

		expect(editor.getDocument().slots[0]?.position).toEqual([2, 2]);
		expect(editor.getDocument().ink[10]).toBe(1);
	});

	test("undoes a drag of many moves to where it started", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.beginGroup();
		for (let x = 0; x < 100; x++) {
			editor.apply([
				moveFirstPlayer([x, x]),
				{ type: "updateMarker", id: "mrk00001", patch: { position: [x, 0] } },
			]);
		}
		editor.endGroup();
		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
	});

	test("undoes a brush stroke painting over its own cells to the ink before it", () => {
		const editor = PlanEditor.create(typicalPlan());
		const inkBefore = editor.getDocument().ink;

		editor.beginGroup();
		editor.apply({
			type: "setInk",
			cells: [
				[0, 1],
				[1, 1],
			],
		});
		editor.apply({
			type: "setInk",
			cells: [
				[1, 2],
				[2, 2],
			],
		});
		editor.endGroup();
		editor.undo();

		expect(editor.getDocument().ink).toEqual(inkBefore);
	});

	test("clears the redo history on a new edit", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(moveFirstPlayer([1, 1]));
		editor.undo();
		editor.apply(moveFirstPlayer([2, 2]));

		expect(editor.canRedo()).toBe(false);
	});

	test("closes an open group when undoing", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.beginGroup();
		editor.apply(moveFirstPlayer([1, 1]));
		editor.undo();
		editor.endGroup();

		expect(editor.getDocument()).toEqual(typicalPlan());
		expect(editor.canRedo()).toBe(true);
	});

	test("records no step for operations that change nothing", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply({ type: "removeDrawing", id: "nope" });

		expect(editor.canUndo()).toBe(false);
	});

	test("keeps only the newest steps", () => {
		const editor = PlanEditor.create(typicalPlan());

		for (let x = 0; x <= PlanEditor.HISTORY_LIMIT; x++) {
			editor.apply(moveFirstPlayer([x, x]));
		}
		let undos = 0;
		while (editor.canUndo()) {
			editor.undo();
			undos++;
		}

		expect(undos).toBe(PlanEditor.HISTORY_LIMIT);
		expect(editor.getDocument().slots[0]?.position).toEqual([0, 0]);
	});

	test("records no step for an endGroup without a group or a group changing nothing", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.endGroup();
		editor.beginGroup();
		editor.apply({ type: "removeDrawing", id: "nope" });
		editor.endGroup();
		editor.apply(moveFirstPlayer([1, 1]));
		editor.undo();

		expect(editor.canUndo()).toBe(false);
	});

	test("records no step for a group ending where it began", () => {
		const editor = PlanEditor.create(typicalPlan());
		const startPosition = editor.getDocument().slots[0]!.position!;

		editor.beginGroup();
		editor.apply(moveFirstPlayer([5, 5]));
		editor.apply(moveFirstPlayer(startPosition));
		editor.endGroup();

		expect(editor.canUndo()).toBe(false);
	});

	test("updates the history before telling subscribers", () => {
		const editor = PlanEditor.create(typicalPlan());
		const seen: Array<{ canUndo: boolean; canRedo: boolean }> = [];
		editor.subscribe(() =>
			seen.push({ canUndo: editor.canUndo(), canRedo: editor.canRedo() }),
		);

		editor.apply(moveFirstPlayer([1, 1]));
		editor.undo();
		editor.redo();
		editor.undo();
		editor.apply(moveFirstPlayer([2, 2]));

		expect(seen).toEqual([
			{ canUndo: true, canRedo: false },
			{ canUndo: false, canRedo: true },
			{ canUndo: true, canRedo: false },
			{ canUndo: false, canRedo: true },
			{ canUndo: true, canRedo: false },
		]);
	});

	test("tells subscribers what was applied, undo included", () => {
		const editor = PlanEditor.create(typicalPlan());
		const listener = vi.fn();
		const unsubscribe = editor.subscribe(listener);

		editor.apply(moveFirstPlayer([1, 1]));
		editor.undo();
		unsubscribe();
		editor.redo();

		expect(listener).toHaveBeenCalledTimes(2);
		const tab = editor.getActiveTabId();
		expect(listener.mock.calls[0][0].operations).toEqual([
			{ type: "editBoard", tab, operation: moveFirstPlayer([1, 1]) },
		]);
		expect(listener.mock.calls[1][0].operations).toEqual([
			{
				type: "editBoard",
				tab,
				operation: {
					type: "updatePlayer",
					slot: 0,
					patch: { position: typicalPlan().slots[0]?.position },
				},
			},
		]);
		expect(listener.mock.calls[1][0].previous.slots[0].position).toEqual([
			1, 1,
		]);
	});

	test("starts on the first tab of a plan, a board being a plan of one tab", () => {
		const plan = twoTabs();

		expect(PlanEditor.create(plan).getDocument()).toBe(plan.tabs[0].board);
		expect(PlanEditor.create(typicalPlan()).getPlan().tabs).toHaveLength(1);
	});

	test("edits only the board of the tab shown", () => {
		const editor = PlanEditor.create(twoTabs());

		editor.setActiveTab("tab00002");
		editor.apply({ type: "setInk", cells: [[10, 1]] });

		expect(editor.getDocument().ink[10]).toBe(1);
		expect(editor.getPlan().tabs[0]).toEqual(twoTabs().tabs[0]);
	});

	test("tells subscribers of a tab shown, which is no undo step", () => {
		const editor = PlanEditor.create(twoTabs());
		const listener = vi.fn();
		editor.subscribe(listener);

		editor.setActiveTab("tab00002");
		editor.setActiveTab("tab00002");
		editor.setActiveTab("gone");

		expect(listener).toHaveBeenCalledTimes(1);
		expect(listener.mock.calls[0][0]).toEqual({
			document: twoTabs().tabs[1].board,
			previous: twoTabs().tabs[0].board,
			operations: [],
			switchedTab: true,
		});
		expect(editor.canUndo()).toBe(false);
	});

	test("shows an added tab, and the tab it was added from once undone", () => {
		const editor = PlanEditor.create(twoTabs());

		editor.applyToPlan(PlanTabs.addTab(editor.getPlan(), "tab00001"));

		expect(editor.getPlan().tabs).toHaveLength(3);
		expect(editor.getActiveTabId()).toBe(editor.getPlan().tabs[1].id);

		editor.undo();

		expect(editor.getPlan()).toEqual(twoTabs());
		expect(editor.getActiveTabId()).toBe("tab00001");

		editor.redo();

		expect(editor.getActiveTabId()).toBe(editor.getPlan().tabs[1].id);
	});

	test.each([
		{ why: "the next tab", removed: "tab00001", shown: "tab00002" },
		{
			why: "the one before the last tab",
			removed: "tab00003",
			shown: "tab00002",
		},
	])(
		"shows $why in place of the removed tab that was shown",
		({ removed, shown }) => {
			const editor = PlanEditor.create(
				planOf(typicalPlan(), typicalPlan(), typicalPlan()),
			);
			editor.setActiveTab(removed);

			editor.applyToPlan(PlanTabs.removeTab(editor.getPlan(), removed));

			expect(editor.getActiveTabId()).toBe(shown);

			editor.undo();

			expect(editor.getActiveTabId()).toBe(removed);
			expect(editor.getPlan().tabs).toHaveLength(3);
		},
	);

	test("keeps the tab shown when another one is removed", () => {
		const editor = PlanEditor.create(twoTabs());

		editor.applyToPlan(PlanTabs.removeTab(editor.getPlan(), "tab00002"));

		expect(editor.getActiveTabId()).toBe("tab00001");
	});

	test("undo and redo show the tab the step was made on", () => {
		const editor = PlanEditor.create(twoTabs());
		const listener = vi.fn();
		editor.apply(moveFirstPlayer([1, 1]));
		editor.setActiveTab("tab00002");
		editor.subscribe(listener);

		editor.undo();

		expect(editor.getActiveTabId()).toBe("tab00001");
		expect(editor.getDocument()).toEqual(typicalPlan());
		expect(listener.mock.calls[0][0].switchedTab).toBe(true);

		editor.setActiveTab("tab00002");
		editor.redo();

		expect(editor.getActiveTabId()).toBe("tab00001");
		expect(editor.getDocument().slots[0]?.position).toEqual([1, 1]);
	});

	test("undoes a rename", () => {
		const editor = PlanEditor.create(twoTabs());

		editor.applyToPlan(
			PlanTabs.renameTab(editor.getPlan(), "tab00002", "Retake"),
		);

		expect(editor.getPlan().tabs[1].name).toBe("Retake");

		editor.undo();

		expect(editor.getPlan()).toEqual(twoTabs());
	});

	test("shows the first tab of a plan replacing this one, and the tab from before once undone", () => {
		const editor = PlanEditor.create(twoTabs());
		editor.setActiveTab("tab00002");
		const next: PlanDocument.Plan = {
			tabs: [{ id: "other", name: "", board: typicalPlan() }],
		};

		editor.applyToPlan(PlanTabs.replacePlan(editor.getPlan(), next));

		expect(editor.getPlan()).toEqual(next);
		expect(editor.getActiveTabId()).toBe("other");

		editor.undo();

		expect(editor.getPlan()).toEqual(twoTabs());
		expect(editor.getActiveTabId()).toBe("tab00002");
	});

	test("ends the open group when another tab is shown", () => {
		const editor = PlanEditor.create(twoTabs());

		editor.beginGroup();
		editor.apply(moveFirstPlayer([1, 1]));
		editor.setActiveTab("tab00002");
		editor.apply({ type: "setInk", cells: [[10, 1]] });
		editor.endGroup();
		editor.undo();

		expect(editor.getDocument().ink[10]).toBe(0);
		expect(editor.getPlan().tabs[0].board.slots[0]?.position).toEqual([1, 1]);
	});
});

function twoTabs() {
	return planOf(typicalPlan(), PlanDocument.empty({ stageId: 3, mode: "TC" }));
}
