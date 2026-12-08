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

	// every run builds fresh descriptors, so the tags are updated in place by position
	return (
		<For each={descriptors()} keyed={false}>
			{(descriptor) => <MetaTag descriptor={descriptor()} />}
		</For>
	);
}

function MetaTag(props: { descriptor: MetaDescriptor }) {
	return (
		<>
			{"title" in props.descriptor ? (
				<title>{String(props.descriptor.title)}</title>
			) : "tagName" in props.descriptor ? null : (
				<meta
					name={props.descriptor.name as string | undefined}
					property={props.descriptor.property as string | undefined}
					content={props.descriptor.content as string | undefined}
				/>
			)}
		</>
	);
}
