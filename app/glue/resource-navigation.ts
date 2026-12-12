/**
 * A navigation to a resource route (`/dev/log-in-as`, an API route, `/to/:id` redirecting on the server…)
 * makes a document request, as React Router's does, instead of the router rendering its 404: links and
 * programmatic `navigate()` calls alike.
 */
import { useBeforeLeave } from "@solidjs/router";
import { isResourcePath } from "./route-match";

/** Turns router navigations to a resource route into document navigations; call once in the root layout. */
export function useResourceRouteNavigation(
	routes: Parameters<typeof isResourcePath>[0],
	resourcePatterns: readonly string[],
) {
	useBeforeLeave((event) => {
		if (event.defaultPrevented || typeof event.to !== "string") return;

		const target = new URL(event.to, window.location.href);
		if (
			target.origin !== window.location.origin ||
			!isResourcePath(routes, resourcePatterns, target.pathname)
		) {
			return;
		}

		event.preventDefault();
		if (event.options?.replace) window.location.replace(target.href);
		else window.location.assign(target.href);
	});
}
