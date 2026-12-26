import { createEffect, onSettled } from "solid-js";
import { useLocationKey } from "~/hooks/useLocationKey";
import { DESKTOP_LAYOUT_QUERY, MOBILE_LAYOUT_QUERY } from "./useLayoutSize";

/**
 * Closes the open popovers in `getElement()` (the element itself or any inside it) on
 * navigation, on a press of a link to the page already open (which navigates
 * nowhere) and when the viewport crosses into another layout. For the popovers
 * of the layout shell, which outlive the page they were opened on.
 * Manual popovers are left alone, their owner decides when they show.
 */
export function useClosePopoversOnNavigation(
	getElement: () => HTMLElement | undefined,
) {
	const locationKey = useLocationKey();

	// hydration must not close a popover opened before it, hence only changes count
	createEffect(locationKey, () => hidePopoversWithin(getElement()), {
		defer: true,
	});

	onSettled(() => {
		const element = getElement();
		const onClick = (event: MouseEvent) => {
			if (isPlainClick(event) && isLinkToCurrentPage(event.target)) {
				hidePopoversWithin(element);
			}
		};

		element?.addEventListener("click", onClick);
		return () => element?.removeEventListener("click", onClick);
	});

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

function isPlainClick(event: MouseEvent) {
	return (
		event.button === 0 &&
		!event.metaKey &&
		!event.altKey &&
		!event.ctrlKey &&
		!event.shiftKey
	);
}

function isLinkToCurrentPage(target: EventTarget | null) {
	const link =
		target instanceof Element
			? target.closest<HTMLAnchorElement>("a[href]")
			: null;

	return link?.href === window.location.href;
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
