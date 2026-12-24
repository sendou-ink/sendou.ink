import { revalidate, useBeforeLeave } from "@solidjs/router";

/** A link to the page already open, which the router ignores, loads the page's data again and scrolls to the top (not with `noscroll`). */
export function useReloadOnSameUrlLink() {
	useBeforeLeave((event) => {
		if (event.defaultPrevented || typeof event.to !== "string") return;
		// a mutation's redirect replaces the entry and names the queries it changed, a new state is a navigation
		if (event.options?.replace || event.options?.state) return;

		const target = new URL(event.to, window.location.href);
		if (target.hash || target.href !== window.location.href) return;

		if (event.options?.scroll !== false) window.scrollTo(0, 0);
		revalidate();
	});
}
