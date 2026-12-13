/**
 * React Router's `<Meta />`: the `meta` export of the deepest matched route (a route without one
 * inheriting its parent's, the root's being `rootMeta`) rendered into the head. While a loader's error
 * shows, only the routes down to the one rendering it count, as in React Router. `meta` functions are
 * the routes' unchanged ones. They go through Solid's head registry, where a page off the glue sets its own
 * tags with `useMetaTags`, mounted after these and so overriding them.
 */
import { useLocation } from "@solidjs/router";
import { useHead } from "@solidjs/web";
import { createMemo } from "solid-js";
import { metaTagsToHeadTags } from "~/utils/remix";
import { type Match, useErrorBoundary, useMatches } from "./matches";

type MetaDescriptor = Record<string, unknown>;

type MetaFunction = (args: {
	data: unknown;
	loaderData: unknown;
	params: Record<string, string>;
	location: { pathname: string; search: string; hash: string };
	matches: Match[];
	error: unknown;
}) => MetaDescriptor[] | undefined;

/** The meta tags of the matched routes, for the document head. */
export function Meta(props: { rootMeta: MetaFunction }) {
	const matches = useMatches();
	const errorBoundary = useErrorBoundary();
	const location = useLocation();

	const descriptors = createMemo(() => {
		const boundary = errorBoundary();
		const all = matches();
		const active = boundary ? all.slice(0, boundary.index + 1) : all;
		const error = boundary?.error;

		let meta: MetaDescriptor[] = [];
		for (const [i, match] of active.entries()) {
			const metaFunction =
				i === 0
					? props.rootMeta
					: (match.module?.meta as MetaFunction | undefined);
			if (!metaFunction) continue;

			meta =
				metaFunction({
					data: match.data,
					loaderData: match.data,
					params: match.params,
					location: {
						pathname: location.pathname,
						search: location.search,
						hash: location.hash,
					},
					matches: active.slice(0, i + 1),
					error,
				}) ?? [];
		}

		return meta.flat().filter(Boolean);
	});

	useHead(() => metaTagsToHeadTags(descriptors()));

	return null;
}
