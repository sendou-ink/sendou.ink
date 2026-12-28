import { createEffect } from "solid-js";
import { useLocationKey } from "./useLocationKey";

/**
 * Tells the router where each page it arrives at is scrolled to. It learns that from `scroll` events alone, so going
 * back to a page that never had one would leave the scroll position of the page before it.
 */
export function useKnownScrollPosition() {
	createEffect(useLocationKey(), () => {
		// after the router has written the history entry and restored its position
		queueMicrotask(() => window.dispatchEvent(new Event("scroll")));
	});
}
