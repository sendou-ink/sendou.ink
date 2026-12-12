// twin-of: a.$slug.tsx@13f505ada3f8

import { For, Show } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { Markdown } from "~/components/Markdown";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { invariant } from "~/utils/invariant";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	ARTICLES_MAIN_PAGE,
	articlePreviewUrl,
	navIconUrl,
} from "~/utils/urls";
import { metaTags, type SerializeFrom } from "../../../utils/remix";
import * as Article from "../core/Article";
import type { loader } from "../loaders/a.$slug.server";

export const handle: SendouRouteHandle = {
	breadcrumb: ({ match }) => {
		const data = match.loaderData as SerializeFrom<typeof loader> | undefined;

		if (!data) return [];

		return [
			{
				imgPath: navIconUrl("articles"),
				href: ARTICLES_MAIN_PAGE,
				type: "IMAGE",
			},
		];
	},
};

export const meta: MetaFunction = (args) => {
	invariant(args.params.slug);
	const data = args.loaderData as SerializeFrom<typeof loader> | null;

	if (!data) return [];

	return metaTags({
		title: data.title,
		description: data.description ?? undefined,
		image: {
			url: articlePreviewUrl(args.params.slug),
		},
		location: args.location,
	});
};

export default function ArticlePage() {
	const data = useLoaderData<typeof loader>();
	return (
		<Main>
			<article class="article">
				<h1>{data.title}</h1>
				<div class="text-sm text-lighter" data-testid="article-byline">
					by <Author /> •{" "}
					<LocaleTime
						inline
						date={new Date(data.date)}
						options={{
							day: "numeric",
							month: "numeric",
							year: "numeric",
							// article dates are calendar dates parsed as UTC midnight;
							// formatting in the viewer's zone would shift the day west of UTC
							timeZone: "UTC",
						}}
					/>
				</div>
				<Markdown>
					{Article.bodyWithoutLeadingTitle(data.content, data.title)}
				</Markdown>
			</article>
		</Main>
	);
}

function Author() {
	const data = useLoaderData<typeof loader>();

	return (
		<For each={data.authors} keyed={(author) => author.name}>
			{(author, i) => (
				<>
					<Show when={Article.authorHref(author())} fallback={author().name}>
						{(link) => <a href={link().href}>{author().name}</a>}
					</Show>
					{i() < data.authors.length - 1 ? " & " : ""}
				</>
			)}
		</For>
	);
}
