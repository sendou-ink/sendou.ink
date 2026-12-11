/**
 * React Router's `useFormAction()`: the `action` attribute its `<Form>` / `fetcher.Form` renders, so
 * Solid forms carry the same one (and a no-JS submission posts where React Router's would).
 */
import { useLocation } from "@solidjs/router";
import { type Accessor, useContext } from "solid-js";
import { RouteIdContext, useMatches } from "./matches.solid";

/**
 * The form action for `action` (an absolute or route-relative path): the closest route's path and the
 * current search without one, with `?index` on an index route as React Router adds it.
 */
export function useFormAction(
	action: Accessor<string | undefined>,
): Accessor<string> {
	const location = useLocation();
	const matches = useMatches();
	const routeId = useContext(RouteIdContext);

	return () => {
		const route = matches().find((match) => match.id === routeId);
		const routePath = route?.pathname ?? location.pathname;
		const target = action();

		const resolved = new URL(
			target ?? ".",
			`http://localhost${routePath.replace(/\/?$/, "/")}`,
		);
		const pathname =
			resolved.pathname === "/" ? "/" : resolved.pathname.replace(/\/$/, "");
		let search =
			target === undefined
				? withoutNakedIndex(location.search)
				: resolved.search;

		if ((target === undefined || target === ".") && route?.info?.index) {
			search = search ? search.replace(/^\?/, "?index&") : "?index";
		}

		return `${pathname}${search}`;
	};
}

function withoutNakedIndex(search: string) {
	const params = new URLSearchParams(search);
	const indexValues = params.getAll("index");
	if (!indexValues.some((value) => value === "")) return search;

	params.delete("index");
	for (const value of indexValues.filter(Boolean))
		params.append("index", value);
	const asString = params.toString();

	return asString ? `?${asString}` : "";
}
