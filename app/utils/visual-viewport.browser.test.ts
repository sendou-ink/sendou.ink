import { afterEach, describe, expect, test, vi } from "vitest";
import {
	closeKeyboard,
	openKeyboard,
	shrinkViewport,
} from "~/components/elements/tests/keyboard";
import {
	focusWithoutPanning,
	focusWithoutScrolling,
	keyboardIsOpen,
	visibleViewportRect,
} from "./visual-viewport";

const FOCUSED_ELEMENT_ID = "test-focused-element";

afterEach(() => {
	document.getElementById(FOCUSED_ELEMENT_ID)?.remove();
	closeKeyboard();
});

describe("visibleViewportRect", () => {
	const PANNED = 108;

	afterEach(() => {
		document.body.style.height = "";
		window.scrollTo(0, 0);
		for (const property of ["offsetTop", "pageTop"]) {
			Reflect.deleteProperty(window.visualViewport!, property);
		}
	});

	test.each([
		{
			why: "where client rects are measured from the layout viewport",
			pageTop: PANNED * 2,
			expected: PANNED,
		},
		{
			why: "where they are measured from the visual viewport already (iOS with the keyboard open)",
			pageTop: PANNED,
			expected: 0,
		},
	])("has the top of the visible area $why", ({ pageTop, expected }) => {
		document.body.style.height = "5000px";
		window.scrollTo(0, PANNED);
		fakeViewport({ offsetTop: PANNED, pageTop });

		expect(visibleViewportRect().top).toBe(expected);
	});
});

describe("keyboardIsOpen", () => {
	test("is true when the viewport shrinks with a text input focused", () => {
		openKeyboard();

		expect(keyboardIsOpen()).toBe(true);
	});

	test("ignores a shrunk viewport when nothing is focused", () => {
		shrinkViewport();

		expect(keyboardIsOpen()).toBe(false);
	});

	test.each([
		{ why: "textarea", html: "<textarea></textarea>", expected: true },
		{
			why: "contenteditable",
			html: "<div contenteditable></div>",
			expected: true,
		},
		{ why: "search input", html: '<input type="search">', expected: true },
		{ why: "readonly input", html: "<input readonly>", expected: false },
		{
			why: 'inputmode="none"',
			html: '<input inputmode="none">',
			expected: false,
		},
		{ why: "checkbox", html: '<input type="checkbox">', expected: false },
		{
			why: 'contenteditable="false"',
			html: '<div contenteditable="false" tabindex="0"></div>',
			expected: false,
		},
	])(
		"is $expected with a shrunk viewport and a focused $why",
		({ html, expected }) => {
			focusElement(html);
			shrinkViewport();

			expect(keyboardIsOpen()).toBe(expected);
		},
	);
});

describe("focusWithoutPanning", () => {
	test("focuses a tapped text field itself, so the browser does not scroll to it", () => {
		const input = addElement("<input>");

		const event = touchEnd(input);

		expect(event.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(input);
	});

	test.each([
		{ why: "an already focused text field", html: "<input>", focused: true },
		{ why: "a checkbox", html: '<input type="checkbox">', focused: false },
		{ why: "a button", html: "<button>Send</button>", focused: false },
	])("leaves a tap on $why to the browser", ({ html, focused }) => {
		const element = addElement(html);
		if (focused) element.focus();

		expect(touchEnd(element).defaultPrevented).toBe(false);
	});
});

describe("focusWithoutScrolling", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	test("on iOS hides a contenteditable only while it gets the focus", () => {
		pretendIos();
		const box = addElement("<div contenteditable></div>");

		focusWithoutScrolling(box);

		expect(document.activeElement).toBe(box);
		expect(box.style.opacity).toBe("0");
		vi.runAllTimers();
		expect(box.style.opacity).toBe("");
	});

	test.each([
		{
			why: "an already focused contenteditable",
			html: "<div contenteditable></div>",
			focused: true,
		},
		{ why: "an input", html: "<input>", focused: false },
	])("on iOS never hides $why", ({ html, focused }) => {
		pretendIos();
		const element = addElement(html);
		if (focused) element.focus();

		focusWithoutScrolling(element);

		expect(document.activeElement).toBe(element);
		expect(element.style.opacity).toBe("");
	});
});

function pretendIos() {
	vi.useFakeTimers();
	vi.spyOn(CSS, "supports").mockReturnValue(true);
}

function fakeViewport(properties: { offsetTop: number; pageTop: number }) {
	for (const [property, value] of Object.entries(properties)) {
		Object.defineProperty(window.visualViewport!, property, {
			configurable: true,
			value,
		});
	}
}

function addElement(html: string) {
	const template = document.createElement("template");
	template.innerHTML = html;
	const element = template.content.firstElementChild;
	if (!(element instanceof HTMLElement)) {
		throw new Error(`Not an HTML element: ${html}`);
	}

	element.id = FOCUSED_ELEMENT_ID;
	document.body.append(element);
	return element;
}

function touchEnd(element: HTMLElement) {
	const event = new Event("touchend", { bubbles: true, cancelable: true });
	element.addEventListener("touchend", focusWithoutPanning, { once: true });
	element.dispatchEvent(event);
	return event;
}

function focusElement(html: string) {
	const element = addElement(html);
	element.focus({ preventScroll: true });
	expect(document.activeElement).toBe(element);
}
