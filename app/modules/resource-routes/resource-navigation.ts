/**
 * Navigations that need a document request instead of the router rendering the page, links and programmatic
 * `navigate()` calls alike: to a resource route (`/dev/log-in-as`, an API route, `/to/:id/subs` redirecting on the
 * server…), which would be the router's 404, and to or from a `bare` page.
 */
import { type RouteDefinition, useBeforeLeave } from "@solidjs/router";
import { pagePatternsOf } from "~/utils/route-patterns";
import { needsDocumentLoad } from "./resource-route-match";

/** Turns the router navigations that need it into document navigations; call once in the root layout. */
export function useDocumentNavigation(
	routes: RouteDefinition[],
	resourcePatterns: readonly string[],
) {
	const pagePatterns = pagePatternsOf(routes);
	const barePatterns = pagePatternsOf(routes, { bareOnly: true });

	useBeforeLeave((event) => {
		if (event.defaultPrevented || typeof event.to !== "string") return;

		const target = new URL(event.to, window.location.href);
		if (
			target.origin !== window.location.origin ||
			!needsDocumentLoad({
				from: event.from.pathname,
				to: target.pathname,
				resourcePatterns,
				pagePatterns,
				barePatterns,
			})
		) {
			return;
		}

		event.preventDefault();
		if (event.options?.replace) window.location.replace(target.href);
		else window.location.assign(target.href);
	});
}
