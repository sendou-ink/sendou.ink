/**
 * React Router's `<Meta />`: the `meta` export of the deepest matched route that has one (the root's
 * otherwise) rendered into the head. `meta` functions are the routes' unchanged ones.
 */
import { useLocation } from "@solidjs/router";
import { createMemo, For } from "solid-js";
import { type Match, useMatches } from "./matches.solid";

type MetaDescriptor = Record<string, unknown>;

type MetaFunction = (args: {
	data: unknown;
	loaderData: unknown;
	params: Record<string, string>;
	location: { pathname: string; search: string; hash: string };
	matches: Match[];
}) => MetaDescriptor[] | undefined;

/** The meta tags of the matched routes, for the document head. */
export function Meta(props: { rootMeta: MetaFunction }) {
	const matches = useMatches();
	const location = useLocation();

	const descriptors = createMemo(() => {
		const all = matches();
		const metaMatch = all.findLast(
			(match) => typeof match.module?.meta === "function",
		);
		const metaFunction =
			(metaMatch?.module?.meta as MetaFunction | undefined) ?? props.rootMeta;
		const dataMatch = metaMatch ?? all[0];

		return (
			metaFunction({
				data: dataMatch.data,
				loaderData: dataMatch.data,
				params: dataMatch.params,
				location: {
					pathname: location.pathname,
					search: location.search,
					hash: location.hash,
				},
				matches: all,
			}) ?? []
		);
	});

	return (
		<For each={descriptors()}>
			{(descriptor) => <MetaTag descriptor={descriptor} />}
		</For>
	);
}

function MetaTag(props: { descriptor: MetaDescriptor }) {
	const descriptor = () => props.descriptor;

	return (
		<>
			{"title" in descriptor() ? (
				<title>{String(descriptor().title)}</title>
			) : "tagName" in descriptor() ? null : (
				<meta
					name={descriptor().name as string | undefined}
					property={descriptor().property as string | undefined}
					content={descriptor().content as string | undefined}
				/>
			)}
		</>
	);
}
