/**
 * A navigation to a resource route (`/dev/log-in-as`, an API route, `/to/:id/subs` redirecting on the server…)
 * makes a document request instead of the router rendering its 404: links and programmatic `navigate()` calls alike.
 */
import { type RouteDefinition, useBeforeLeave } from "@solidjs/router";
import { pagePatternsOf } from "~/utils/route-patterns";
import { matchResourcePattern } from "./resource-route-match";

/** Turns router navigations to a resource route into document navigations; call once in the root layout. */
export function useResourceRouteNavigation(
	routes: RouteDefinition[],
	resourcePatterns: readonly string[],
) {
	const pagePatterns = pagePatternsOf(routes);

	useBeforeLeave((event) => {
		if (event.defaultPrevented || typeof event.to !== "string") return;

		const target = new URL(event.to, window.location.href);
		if (
			target.origin !== window.location.origin ||
			!matchResourcePattern({
				pathname: target.pathname,
				resourcePatterns,
				pagePatterns,
			})
		) {
			return;
		}

		event.preventDefault();
		if (event.options?.replace) window.location.replace(target.href);
		else window.location.assign(target.href);
	});
}
