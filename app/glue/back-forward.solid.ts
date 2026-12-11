/**
 * Navigations run the loaders of the routes they enter afresh, as React Router's do: the Solid router
 * would otherwise serve a page from the result cached on the earlier visit, for seconds on a link
 * navigation and for as long as it keeps it (minutes) on a browser back/forward, showing data that went
 * stale while the user was away.
 */
import { query, type RouteDefinition, useLocation } from "@solidjs/router";
import { type Accessor, createEffect, createMemo, onSettled } from "solid-js";
import type { Match } from "./matches.solid";
import { leafPageMatch, pageInfosMatching } from "./route-match";
import { loaderInput } from "./route-table.solid";

/** Drops the cached loader results of the pages a navigation left, so coming back (or a link preloading them later) fetches them again. */
export function useDropLoaderResultsOfLeftPages(matches: Accessor<Match[]>) {
	const shownKeys = createMemo(
		() =>
			matches().flatMap((match) =>
				match.info?.loaderQuery && match.input
					? [match.info.loaderQuery.keyFor(match.input)]
					: [],
			),
		{
			equals: (a, b) =>
				a.length === b.length && a.every((key, i) => key === b[i]),
		},
	);

	let previouslyShownKeys: string[] = [];
	createEffect(shownKeys, (keys) => {
		for (const key of previouslyShownKeys) {
			if (!keys.includes(key)) query.delete(key);
		}
		previouslyShownKeys = keys;
	});
}

/** Drops the cached loader results a back/forward navigation is about to read, unless the page already shows them. */
export function useFreshLoadersOnBackForward(matches: Accessor<Match[]>) {
	const location = useLocation();

	onSettled(() => {
		// imported here: the route table imports this module's importer
		let routes: RouteDefinition[] = [];
		void import("~/routes.solid").then((module) => {
			routes = module.routes;
		});

		const dropEnteredLoaderResults = () => {
			const shownKeys = new Set(
				matches().flatMap((match) =>
					match.info?.loaderQuery
						? [
								match.info.loaderQuery.keyFor(
									loaderInput(
										match.info,
										match.params,
										location.pathname,
										location.search,
									),
								),
							]
						: [],
				),
			);

			const { pathname, search } = window.location;
			const params = leafPageMatch(routes, pathname)?.params ?? {};
			for (const info of pageInfosMatching(routes, pathname)) {
				if (!info.loaderQuery) continue;

				const key = info.loaderQuery.keyFor(
					loaderInput(info, params, pathname, search),
				);
				if (!shownKeys.has(key)) query.delete(key);
			}
		};

		// capture: runs before the router's own listener starts the navigation
		window.addEventListener("popstate", dropEnteredLoaderResults, {
			capture: true,
		});

		return () =>
			window.removeEventListener("popstate", dropEnteredLoaderResults, {
				capture: true,
			});
	});
}
