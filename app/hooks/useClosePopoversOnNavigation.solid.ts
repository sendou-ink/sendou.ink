// twin-of: useClosePopoversOnNavigation.ts@4f4572ada474
import { useLocation } from "@solidjs/router";
import { createEffect, onSettled } from "solid-js";
import { DESKTOP_LAYOUT_QUERY, MOBILE_LAYOUT_QUERY } from "./useLayoutSize";

/**
 * Closes the open popovers in `getElement()` (the element itself or any inside it) on
 * navigation and when the viewport crosses into another layout. For the
 * popovers of the layout shell, which outlive the page they were opened on.
 * Manual popovers are left alone, their owner decides when they show.
 */
export function useClosePopoversOnNavigation(
	getElement: () => HTMLElement | undefined,
) {
	const location = useLocation();

	// hydration must not close a popover opened before it, hence only changes count
	createEffect(
		() => location.key,
		() => hidePopoversWithin(getElement()),
		{ defer: true },
	);

	onSettled(() => {
		const breakpoints = [MOBILE_LAYOUT_QUERY, DESKTOP_LAYOUT_QUERY].map(
			(query) => window.matchMedia(query),
		);
		const onChange = () => hidePopoversWithin(getElement());

		for (const breakpoint of breakpoints) {
			breakpoint.addEventListener("change", onChange);
		}
		return () => {
			for (const breakpoint of breakpoints) {
				breakpoint.removeEventListener("change", onChange);
			}
		};
	});
}

function hidePopoversWithin(element: HTMLElement | undefined) {
	if (!element) return;

	for (const popover of [
		element,
		...element.querySelectorAll<HTMLElement>("[popover]"),
	]) {
		if (popover.popover !== "manual" && popover.matches(":popover-open")) {
			popover.hidePopover();
		}
	}
}
