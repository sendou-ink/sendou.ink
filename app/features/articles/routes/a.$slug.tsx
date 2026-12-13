import type { RouteProps } from "@solidjs/router";
import { createMemo, For, Show } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { Markdown } from "~/components/Markdown";
import { useMetaTags } from "~/hooks/useMetaTags";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	ARTICLES_MAIN_PAGE,
	articlePreviewUrl,
	navIconUrl,
} from "~/utils/urls";
import * as queries from "../api/article-queries";
import { ARTICLE_DATE_FORMAT } from "../articles-constants";
import * as Article from "../core/Article";

export const handle: SendouRouteHandle = {
	breadcrumb: () => ({
		imgPath: navIconUrl("articles"),
		href: ARTICLES_MAIN_PAGE,
		type: "IMAGE",
	}),
};

export default function ArticlePage(props: RouteProps<"/a/:slug">) {
	const article = createMemo(() => queries.article(props.params.slug));

	useMetaTags(() => ({
		title: article().title,
		description: article().description ?? undefined,
		image: { url: articlePreviewUrl(props.params.slug) },
	}));

	return (
		<Main>
			<article class="article">
				<h1>{article().title}</h1>
				<div class="text-sm text-lighter" data-testid="article-byline">
					by <Authors authors={article().authors} /> •{" "}
					<LocaleTime
						inline
						date={article().date}
						options={ARTICLE_DATE_FORMAT}
					/>
				</div>
				<Markdown>
					{Article.bodyWithoutLeadingTitle(article().content, article().title)}
				</Markdown>
			</article>
		</Main>
	);
}

function Authors(props: { authors: Article.ArticleAuthor[] }) {
	return (
		<For each={props.authors} keyed={(author) => author.name}>
			{(author, i) => (
				<>
					<Show when={Article.authorHref(author())} fallback={author().name}>
						{(href) => <a href={href()}>{author().name}</a>}
					</Show>
					{i() < props.authors.length - 1 ? " & " : ""}
				</>
			)}
		</For>
	);
}
