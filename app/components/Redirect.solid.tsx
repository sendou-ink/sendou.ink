// twin-of: Redirect.tsx@fbdce851bf51
import { useNavigate } from "@solidjs/router";
import { createEffect } from "solid-js";
import { isResourcePath } from "~/glue/route-match";
import { resourcePatterns, routes } from "~/routes.solid";

export function Redirect(props: { to: string }) {
	const navigate = useNavigate();

	createEffect(
		() => props.to,
		(to) => {
			// a resource route (e.g. `/to/:id` redirecting on the server) needs a document request, as React Router's
			// navigation fetched its loader; the router would navigate to its 404
			const { pathname } = new URL(to, window.location.href);
			if (isResourcePath(routes, resourcePatterns, pathname)) {
				window.location.assign(to);
				return;
			}

			navigate(to);
		},
	);

	return null;
}
