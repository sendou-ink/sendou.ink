const listeners = new Set<() => void>();

let pendingNavigation: { pathname: string; search: string } | null = null;

/**
 * Fires on our own `history.replaceState` writes (`loader: false`) and on our own navigations starting or settling, which are invisible to `useLocation()`.
 * Other router navigations (including back/forward) are not notified here: consumers rerender through `useLocation()`,
 * in the same commit as the router, so the new params never paint ahead of the route (and its scroll reset).
 */
export function subscribe(listener: () => void) {
	listeners.add(listener);

	return () => {
		listeners.delete(listener);
	};
}

export function notify() {
	for (const listener of listeners) {
		listener();
	}
}

/** Search of the URL a still loading write navigates to, if it targets this pathname. Ahead of `window.location` until the navigation commits. */
export function pendingSearch(pathname: string): string | null {
	if (!pendingNavigation || pendingNavigation.pathname !== pathname) {
		return null;
	}

	return pendingNavigation.search;
}

/** Tracks a write's navigation until it settles, so writes made meanwhile build on it instead of the URL it replaces. */
export function trackPendingNavigation(
	{ pathname, search }: { pathname: string; search: string },
	navigation: Promise<void>,
) {
	const tracked = { pathname, search };
	pendingNavigation = tracked;
	notify();

	void navigation.finally(() => {
		if (pendingNavigation !== tracked) return;

		pendingNavigation = null;
		notify();
	});
}
