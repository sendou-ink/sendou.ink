import { useIsRouting, useLocation } from "@solidjs/router";
import { createEffect, createMemo, createSignal, onFlush } from "solid-js";
import * as NavigationProgress from "./navigation-progress";

/**
 * The page a nav menu's item was picked for, while it loads: the item shows a spinner in place of
 * the site-wide loading bar, and the menu stays open until the page is shown (`onShown`).
 * `pendingKey` is an accessor.
 */
export function usePendingNavigation(options: { onShown?: () => void } = {}) {
	const location = useLocation();
	const isRouting = useIsRouting();
	const [pendingKey, setPendingKey] = createSignal<string | null>(null);

	const currentUrl = createMemo(
		() => location.pathname + location.search + location.hash,
	);
	/** Where the picked page was navigated to from, `null` when none is loading. */
	let navigationStartUrl: string | null = null;
	let wasRouting = false;
	// the pending key is left out of the compute: read next to the location, its writes would wait for the navigation
	createEffect(
		() => ({ url: currentUrl(), routing: isRouting() }),
		({ url, routing }) => {
			const stoppedRouting = wasRouting && !routing;
			wasRouting = routing;
			if (navigationStartUrl === null) return;

			// done without leaving the page: the picked page redirected back here, or the navigation was cancelled
			if (url !== navigationStartUrl || stoppedRouting) {
				navigationStartUrl = null;
				setPendingKey(null);
				options.onShown?.();
			}
		},
	);

	/** Call from the item's click handler, returns whether it started. A modifier click opens the page in a new tab, so it is left alone. */
	const start = (
		event: MouseEvent & { currentTarget: HTMLAnchorElement },
		key: string,
	) => {
		if (
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return false;
		}

		// the router doesn't navigate to the page already shown, nothing to wait for
		const target = new URL(event.currentTarget.href);
		if (target.pathname + target.search + target.hash === currentUrl()) {
			options.onShown?.();
			return false;
		}

		navigationStartUrl = currentUrl();
		NavigationProgress.claim();
		// lands on its own, not held until the navigation it waits for is done
		onFlush(() => setPendingKey(key));
		return true;
	};

	/** The menu closed before the page was shown: the loading bar takes over. */
	const cancel = () => {
		if (navigationStartUrl === null) return;

		navigationStartUrl = null;
		setPendingKey(null);
		NavigationProgress.release();
	};

	return { pendingKey, start, cancel };
}
