import { createSignal } from "solid-js";
import { describe, expect, test } from "vitest";
import type { BuildAbilitiesTupleWithUnknown } from "~/modules/in-game-lists/types";
import { render } from "~/utils/test-render";
import { AbilitiesSelector } from "./AbilitiesSelector";
import styles from "./AbilitiesSelector.module.css";

const BUILD: BuildAbilitiesTupleWithUnknown = [
	["ISM", "RSU", "SSU", "UNKNOWN"],
	["UNKNOWN", "UNKNOWN", "UNKNOWN", "UNKNOWN"],
	["UNKNOWN", "UNKNOWN", "UNKNOWN", "UNKNOWN"],
];

function Selector() {
	const [abilities, setAbilities] = createSignal(BUILD);

	return (
		<AbilitiesSelector
			selectedAbilities={abilities()}
			onChange={setAbilities}
		/>
	);
}

function slotOf(ability: string) {
	return document
		.querySelector(
			`[data-testid="ability-selector"] [data-testid="${ability}-ability"]`,
		)!
		.closest(`.${styles.slot}`)!;
}

function slotsInDragState() {
	return document.querySelectorAll(`.${styles.dimmed}, .${styles.dragSource}`);
}

function highlightedSlots() {
	return document.querySelectorAll(`.${styles.highlighted}`);
}

function dragOverlay() {
	return document.querySelector(`.${styles.dragOverlay}`);
}

function pointer(type: string, target: EventTarget, x: number, y: number) {
	target.dispatchEvent(
		new PointerEvent(type, {
			isPrimary: true,
			pointerType: "mouse",
			bubbles: true,
			cancelable: true,
			clientX: x,
			clientY: y,
			button: 0,
			buttons: type === "pointerup" ? 0 : 1,
		}),
	);
}

function centerOf(element: Element) {
	const rect = element.getBoundingClientRect();
	return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

const nextFrame = () =>
	new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

describe("AbilitiesSelector", () => {
	test("leaves no slot dimmed when a drag is released before its start has rendered", async () => {
		render(() => <Selector />);
		const source = slotOf("RSU");
		const { x, y } = centerOf(source);

		pointer("pointerdown", source, x, y);
		pointer("pointermove", document, x + 6, y);
		pointer("pointerup", document, x + 6, y);
		await nextFrame();
		await nextFrame();

		expect(slotsInDragState()).toHaveLength(0);
	});

	test("swaps two slots by dragging one onto the other and undims afterwards", async () => {
		render(() => <Selector />);
		const from = centerOf(slotOf("RSU"));
		const to = centerOf(slotOf("SSU"));

		pointer("pointerdown", slotOf("RSU"), from.x, from.y);
		pointer("pointermove", document, from.x + 6, from.y);
		await expect.poll(highlightedSlots).toHaveLength(1);
		pointer("pointermove", document, to.x, to.y);
		await expect
			.poll(() => slotOf("SSU").classList.contains(styles.highlighted))
			.toBe(true);
		expect(slotOf("RSU").classList.contains(styles.dragSource)).toBe(true);
		pointer("pointerup", document, to.x, to.y);

		await expect
			.poll(() =>
				[
					...document.querySelectorAll(
						'[data-testid="ability-selector"] [data-testid$="-ability"]',
					),
				]
					.slice(0, 3)
					.map((element) => element.getAttribute("data-testid")),
			)
			.toEqual(["ISM-ability", "SSU-ability", "RSU-ability"]);
		await expect.poll(slotsInDragState).toHaveLength(0);
	});

	test("removes an ability dragged out of the slots", async () => {
		render(() => <Selector />);
		const from = centerOf(slotOf("RSU"));

		pointer("pointerdown", slotOf("RSU"), from.x, from.y);
		pointer("pointermove", document, from.x + 6, from.y);
		await expect.poll(highlightedSlots).toHaveLength(1);
		pointer("pointermove", document, from.x, from.y - 300);
		await expect.poll(highlightedSlots).toHaveLength(0);
		expect(dragOverlay()?.classList.contains(styles.dropRemoves)).toBe(true);
		pointer("pointerup", document, from.x, from.y - 300);

		await expect
			.poll(() =>
				document.querySelector(
					'[data-testid="ability-selector"] [data-testid="RSU-ability"]',
				),
			)
			.toBeNull();
		await expect.poll(slotsInDragState).toHaveLength(0);
	});

	test("does not show the drop as removing when a drag from a slot starts", async () => {
		render(() => <Selector />);
		const { x, y } = centerOf(slotOf("RSU"));
		const records: MutationRecord[] = [];
		const observer = new MutationObserver((batch) => records.push(...batch));
		observer.observe(document.body, {
			attributeFilter: ["class"],
			attributeOldValue: true,
			subtree: true,
		});

		pointer("pointerdown", slotOf("RSU"), x, y);
		pointer("pointermove", document, x + 6, y);
		await expect.poll(highlightedSlots).toHaveLength(1);
		observer.disconnect();
		const overlayClassNames = [
			dragOverlay()?.className,
			...records
				.filter((record) => record.target === dragOverlay())
				.map((record) => record.oldValue),
		];
		pointer("pointerup", document, x + 6, y);

		expect(overlayClassNames).toEqual([styles.dragOverlay]);
	});
});
