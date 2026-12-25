const KEYBOARD_MIN_HEIGHT = 150;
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
	const viewport = window.visualViewport;
	if (!viewport) return false;

	return (
		window.innerHeight - viewport.height * viewport.scale >
			KEYBOARD_MIN_HEIGHT &&
		document.activeElement?.matches(KEYBOARD_INPUT_SELECTOR) === true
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
	target.focus({ preventScroll: true });
}
