import { onSettled } from "solid-js";
import {
	keyboardIsOpen,
	viewportHasKeyboardGap,
} from "~/utils/visual-viewport";

const HEIGHT_PROPERTY = "--visual-viewport-height";
const OFFSET_TOP_PROPERTY = "--visual-viewport-offset-top";
const KEYBOARD_OPEN_ATTRIBUTE = "data-keyboard-open";

// Syncs the ACTUAL visual viewport to two CSS variables (and whether the mobile keyboard is open to an attribute on <html>)
// so elements can respect the space taken by the mobile keyboard
// (not written on mount: until the viewport changes the CSS fallbacks match, and every write restyles the whole document)
export function useVisualViewport() {
	onSettled(() => {
		const viewport = window.visualViewport;
		if (!viewport) return;

		const root = document.documentElement;
		let lastHeight: number | null = null;
		let lastOffsetTop: number | null = null;
		let lastIsOpen = false;

		const update = () => {
			const isOpen = keyboardIsOpen();
			// iOS reports the viewport only once the keyboard has slid away, leaving the space it took empty until then
			const isClosing = !isOpen && viewportHasKeyboardGap();

			const height = isClosing ? root.clientHeight : viewport.height;
			const offsetTop = isClosing ? 0 : viewport.offsetTop;
			if (
				height === lastHeight &&
				offsetTop === lastOffsetTop &&
				isOpen === lastIsOpen
			) {
				return;
			}

			lastHeight = height;
			lastOffsetTop = offsetTop;
			lastIsOpen = isOpen;

			root.style.setProperty(HEIGHT_PROPERTY, `${height}px`);
			root.style.setProperty(OFFSET_TOP_PROPERTY, `${offsetTop}px`);
			root.toggleAttribute(KEYBOARD_OPEN_ATTRIBUTE, isOpen);
		};

		// a keyboard brought back before it has slid away reports nothing either, so the focus is followed too
		let focusFrame = 0;
		const updateAfterFocusChange = () => {
			if (!viewportHasKeyboardGap()) return;

			cancelAnimationFrame(focusFrame);
			// between two text fields nothing is focused for a moment
			focusFrame = requestAnimationFrame(update);
		};

		viewport.addEventListener("resize", update);
		viewport.addEventListener("scroll", update);
		document.addEventListener("focusin", updateAfterFocusChange);
		document.addEventListener("focusout", updateAfterFocusChange);

		return () => {
			viewport.removeEventListener("resize", update);
			viewport.removeEventListener("scroll", update);
			document.removeEventListener("focusin", updateAfterFocusChange);
			document.removeEventListener("focusout", updateAfterFocusChange);
			cancelAnimationFrame(focusFrame);
			root.style.removeProperty(HEIGHT_PROPERTY);
			root.style.removeProperty(OFFSET_TOP_PROPERTY);
			root.removeAttribute(KEYBOARD_OPEN_ATTRIBUTE);
		};
	});
}
