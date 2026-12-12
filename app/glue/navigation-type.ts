/**
 * React Router's `useNavigationType()` for the Solid build: `"POP"` for the document load and back/forward
 * (and reload), `"PUSH"` for the navigations the app makes (a replacing one included, where React Router says
 * `"REPLACE"`). Read through the Navigation API's history entries, which a back/forward lands on again and
 * `replaceState` keeps the key of.
 */
import { useLocation } from "@solidjs/router";
import { isServer } from "@solidjs/web";
import { type Accessor, createMemo } from "solid-js";

type NavigationType = "POP" | "PUSH";

interface NavigationApi {
	currentEntry: { key: string; url: string | null } | null;
	addEventListener(
		type: "currententrychange",
		listener: (event: Event & { navigationType: string | null }) => void,
	): void;
}

/** How the history entry with the key was last arrived at, the entry at the time this module loaded being the document load's. */
const arrivals = new Map<string, NavigationType>();
let isTracking = false;

/** How the location shown was navigated to. On the server always `"POP"`, as React Router's is. */
export function useNavigationType(): Accessor<NavigationType> {
	const location = useLocation();

	return createMemo(() => {
		const href = `${location.pathname}${location.search}${location.hash}`;
		// committed location changes, a new history state included, are new navigations
		void location.state;
		if (isServer) return "POP";

		return navigationTypeOf(href);
	});
}

function navigationTypeOf(href: string): NavigationType {
	const navigation = navigationApi();
	trackArrivals(navigation);

	// a router not on the browser's history (a memory router in tests) has only its first location to tell of
	if (typeof window.history.state?._depth !== "number") return "POP";

	// the router writes the history entry of its own navigations only once they have landed
	const { pathname, search, hash } = window.location;
	if (`${pathname}${search}${hash}` !== href) return "PUSH";

	const key = navigation?.currentEntry?.key;
	if (!key) return "POP";

	return arrivals.get(key) ?? "POP";
}

function trackArrivals(navigation: NavigationApi | undefined) {
	if (isTracking || !navigation) return;
	isTracking = true;

	navigation.addEventListener("currententrychange", (event) => {
		const key = navigation.currentEntry?.key;
		if (!key) return;

		if (event.navigationType === "push") {
			arrivals.set(key, "PUSH");
		} else if (
			event.navigationType === "traverse" ||
			event.navigationType === "reload"
		) {
			arrivals.set(key, "POP");
		}
		// a replace keeps the key and how it was arrived at: the router stamps its own state with one
	});
}

function navigationApi() {
	return (window as Window & { navigation?: NavigationApi }).navigation;
}

if (!isServer) trackArrivals(navigationApi());
