import { afterEach, describe, expect, test } from "vitest";
import {
	closeKeyboard,
	KEYBOARD_HEIGHT,
	openKeyboard,
	shrinkViewport,
} from "~/components/elements/tests/keyboard";
import { render } from "~/utils/test-render";
import { useVisualViewport } from "./useVisualViewport";

afterEach(closeKeyboard);

describe("useVisualViewport", () => {
	test("gives the keyboard's space back as the text field loses focus, before the viewport is reported to have grown", async () => {
		await renderWithOpenKeyboard();

		activeElement().blur();

		await expect.poll(keyboardState).toEqual({
			isOpen: false,
			height: document.documentElement.clientHeight,
		});
	});

	test("ignores the old size reported while the keyboard slides away", async () => {
		await renderWithOpenKeyboard();
		activeElement().blur();
		await expect.poll(() => keyboardState().isOpen).toBe(false);

		window.visualViewport!.dispatchEvent(new Event("scroll"));

		expect(keyboardState().height).toBe(document.documentElement.clientHeight);
	});

	test("never makes room for a keyboard it doesn't take to be open", async () => {
		await renderWithOpenKeyboard();
		activeElement().blur();
		closeKeyboard();
		shrinkViewport();

		window.visualViewport!.dispatchEvent(new Event("resize"));

		expect(keyboardState()).toEqual({
			isOpen: false,
			height: document.documentElement.clientHeight,
		});
	});

	test("makes room again when a text field is focused before the keyboard has slid away, with no new size reported", async () => {
		await renderWithOpenKeyboard();
		const whileOpen = keyboardState();
		const field = activeElement();
		field.blur();
		await expect.poll(() => keyboardState().isOpen).toBe(false);

		field.focus();

		await expect.poll(keyboardState).toEqual(whileOpen);
	});

	test("keeps making room for the keyboard when the focus moves to another text field", async () => {
		const screen = await renderWithOpenKeyboard();
		const whileOpen = keyboardState();

		screen.getByRole("textbox", { name: "Other" }).element().focus();
		await nextFrame();
		await nextFrame();

		expect(keyboardState()).toEqual(whileOpen);
	});
});

async function renderWithOpenKeyboard() {
	const screen = await render(() => {
		useVisualViewport();
		return <input aria-label="Other" />;
	});
	openKeyboard();
	expect(keyboardState()).toEqual({
		isOpen: true,
		height: window.innerHeight - KEYBOARD_HEIGHT,
	});
	return screen;
}

function keyboardState() {
	const root = document.documentElement;
	return {
		isOpen: root.hasAttribute("data-keyboard-open"),
		height: Number.parseFloat(
			root.style.getPropertyValue("--visual-viewport-height"),
		),
	};
}

function activeElement() {
	return document.activeElement as HTMLElement;
}

function nextFrame() {
	return new Promise((resolve) => requestAnimationFrame(resolve));
}
