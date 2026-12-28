const KEYBOARD_MIN_HEIGHT = 150;
const IOS_SCROLL_DECISION_MS = 100;
const KEYBOARD_INPUT_SELECTOR = `:is(
	input:is(:not([type]), [type="text"], [type="search"], [type="email"], [type="url"], [type="tel"], [type="password"], [type="number"]),
	textarea,
	[contenteditable]:not([contenteditable="false"])
):not([readonly], [inputmode="none"])`;

export interface VisibleViewportRect {
	top: number;
	left: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
}

export function visibleViewportRect(): VisibleViewportRect {
	const root = document.documentElement;
	const layoutWidth = root.clientWidth;
	const layoutHeight = root.clientHeight;
	const viewport = window.visualViewport;
	if (!viewport) {
		return {
			top: 0,
			left: 0,
			right: layoutWidth,
			bottom: layoutHeight,
			width: layoutWidth,
			height: layoutHeight,
		};
	}

	// not `offsetTop`: with the keyboard open iOS measures client rects from the visual viewport already
	const top = viewport.pageTop + root.getBoundingClientRect().top;
	const left = viewport.offsetLeft;
	const right = Math.min(layoutWidth, left + viewport.width);
	const bottom = Math.min(layoutHeight, top + viewport.height);

	return {
		top,
		left,
		right,
		bottom,
		width: right - left,
		height: bottom - top,
	};
}

// iOS 18 can report a viewport gap with no keyboard (e.g. a stale innerHeight), so the gap only counts while something that brings up the keyboard is focused
export function keyboardIsOpen() {
	return (
		viewportHasKeyboardGap() &&
		document.activeElement?.matches(KEYBOARD_INPUT_SELECTOR) === true
	);
}

/** Whether the viewport is short by at least a keyboard, also true while one slides away. */
export function viewportHasKeyboardGap() {
	const viewport = window.visualViewport;
	if (!viewport) return false;

	return (
		document.documentElement.clientHeight - viewport.height * viewport.scale >
		KEYBOARD_MIN_HEIGHT
	);
}

/**
 * Touch end handler for a fixed element that already makes room for the keyboard itself: focuses the tapped text field
 * without iOS also scrolling the page to reveal it, which would move the element away and show what is behind it
 */
export function focusWithoutPanning(event: {
	target: EventTarget | null;
	preventDefault: () => void;
}) {
	const { target } = event;
	if (
		!(target instanceof HTMLElement) ||
		!target.matches(KEYBOARD_INPUT_SELECTOR) ||
		target === document.activeElement
	) {
		return;
	}

	event.preventDefault();
	focusWithoutScrolling(target);
}

/** Focuses a text field that is in view already, without iOS scrolling the page to it. */
export function focusWithoutScrolling(element: HTMLElement) {
	if (element === document.activeElement) return;

	// iOS 27 scrolls to a contenteditable despite `preventScroll`, but never to one that is invisible as the keyboard comes up
	if (
		element.isContentEditable &&
		CSS.supports("-webkit-touch-callout", "none")
	) {
		element.style.opacity = "0";
		setTimeout(() => {
			element.style.opacity = "";
		}, IOS_SCROLL_DECISION_MS);
	}
	element.focus({ preventScroll: true });
}
