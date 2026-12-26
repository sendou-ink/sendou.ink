import { useLocation } from "@solidjs/router";
import { createEffect } from "solid-js";
import { PAGE_VIEW_HEADER } from "./analytics-constants";

/** Reports a view of the page to the server (`pageViewMiddleware`) on load and whenever the path changes. Search param changes and revalidations aren't views. */
export function usePageViewReporting() {
	const location = useLocation();

	createEffect(
		() => location.pathname,
		(pathname) => {
			reportPageView(pathname);
		},
	);
}

/** Counts a view of the page at `pathname` (`pageViewMiddleware`), also for a feature used without visiting its page, e.g. the scanner started from the header. */
export function reportPageView(pathname: string) {
	fetch(pathname, {
		headers: { [PAGE_VIEW_HEADER]: "1" },
		keepalive: true,
	}).catch(() => {});
}
