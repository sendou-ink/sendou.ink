import { describe, expect, test, vi } from "vitest";
import { typicalPlan } from "../tests/fixtures";
import * as PlanChrome from "./PlanChrome";
import * as PlanEditor from "./PlanEditor";
import * as PlanSelection from "./PlanSelection";
import * as PlanTools from "./PlanTools";

describe("PlanChrome.slots", () => {
	test("stays the same object while a token is dragged", () => {
		const editor = PlanEditor.create(typicalPlan());
		const slots = PlanChrome.slots(editor);
		const listener = vi.fn();
		slots.subscribe(listener);
		const before = slots.get();

		editor.apply({
			type: "updatePlayer",
			slot: 0,
			patch: { position: [10, 10] },
		});

		expect(slots.get()).toBe(before);
		expect(listener).not.toHaveBeenCalled();
	});

	test("changes when a player's slot shows something else", () => {
		const editor = PlanEditor.create(typicalPlan());
		const slots = PlanChrome.slots(editor);
		const listener = vi.fn();
		slots.subscribe(listener);

		editor.apply({ type: "updatePlayer", slot: 0, patch: { label: "Kiver" } });

		expect(slots.get().players[0]?.label).toBe("Kiver");
		expect(listener).toHaveBeenCalledOnce();
	});

	test("tells whether a token is on the map", () => {
		const editor = PlanEditor.create(typicalPlan());
		const slots = PlanChrome.slots(editor);

		editor.apply({ type: "updatePlayer", slot: 1, patch: { hidden: true } });

		expect(slots.get().players[0]?.isOnMap).toBe(true);
		expect(slots.get().players[1]?.isOnMap).toBe(false);
	});
});

describe("PlanChrome.tabs", () => {
	test("stays the same object while drawings move", () => {
		const editor = PlanEditor.create(typicalPlan());
		const tabs = PlanChrome.tabs(editor);
		const before = tabs.get();

		editor.apply({ type: "removeDrawing", id: "stroke00" });

		expect(tabs.get()).toBe(before);
	});
});

describe("PlanChrome.drawingStyle", () => {
	test("follows the selection and the tools", () => {
		const editor = PlanEditor.create(typicalPlan());
		const selection = PlanSelection.create();
		const tools = PlanTools.create();
		const style = PlanChrome.drawingStyle({ editor, selection, tools });
		const listener = vi.fn();
		style.subscribe(listener);

		selection.set({ type: "drawings", ids: ["arrow000"] });

		expect(style.get()).toEqual({
			color: "#ff4d4d",
			size: "M",
			lineStyle: "solid",
		});
		expect(listener).toHaveBeenCalledOnce();
	});
});
