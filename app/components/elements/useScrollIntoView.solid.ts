// twin-of: useScrollIntoView.ts@7da84690ddfb
import { type Accessor, createEffect } from "solid-js";
import { isScrollLocked } from "~/modules/scroll-lock/scroll-lock";
import { keyboardIsOpen } from "~/utils/visual-viewport";
import { floatingBounds } from "./useFloatingLayer";

const PADDING_PROPERTY = "--floating-viewport-padding";

// Brings the anchor of an open popover back on screen if the mobile keyboard opens over it
export function useScrollIntoView(
	isOpen: Accessor<boolean>,
	getAnchor: () => Element | null,
) {
	createEffect(isOpen, (open) => {
		const viewport = window.visualViewport;
		if (!open || !viewport) return;

		const onResize = () => {
			if (!keyboardIsOpen()) return;
			const anchor = getAnchor();
			if (anchor) {
				revealAboveKeyboard(anchor);
			}
		};

		viewport.addEventListener("resize", onResize);
		return () => viewport.removeEventListener("resize", onResize);
	});
}

function revealAboveKeyboard(anchor: Element) {
	anchor.scrollIntoView({ block: "nearest", inline: "nearest" });
	if (isScrollLocked()) return;

	const padding =
		Number.parseFloat(
			getComputedStyle(anchor).getPropertyValue(PADDING_PROPERTY),
		) || 0;
	const bounds = floatingBounds(anchor);
	const rect = anchor.getBoundingClientRect();
	const below = rect.bottom - (bounds.bottom - padding);
	const above = bounds.top + padding - rect.top;

	if (below > 0) {
		window.scrollBy({ top: below });
	} else if (above > 0) {
		window.scrollBy({ top: -above });
	}
}
