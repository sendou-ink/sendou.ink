import { createMemo, For } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { ARTICLES_MAIN_PAGE, articlePage, navIconUrl } from "~/utils/urls";
import * as queries from "../api/article-queries";
import { ARTICLE_DATE_FORMAT } from "../articles-constants";
import styles from "./a.module.css";

export const handle: SendouRouteHandle = {
	breadcrumb: () => ({
		imgPath: navIconUrl("articles"),
		href: ARTICLES_MAIN_PAGE,
		type: "IMAGE",
	}),
};

export default function ArticlesMainPage() {
	const { t, i18n } = useTranslation(["common"]);
	const articles = createMemo(() => queries.newestArticles());
	const authorList = createMemo(
		() => new Intl.ListFormat(i18n.language, { style: "short" }),
	);

	useMetaTags(() => ({
		title: "Articles",
		ogTitle: "Splatoon articles",
		description:
			"Articles about the competitive side of Splatoon. Written by various community members.",
		image: ogPageImage("articles"),
	}));

	return (
		<Main class="stack lg">
			<ul class={styles.list}>
				<For each={articles()} keyed={(article) => article.slug}>
					{(article) => (
						<li>
							<a href={articlePage(article().slug)} class={styles.title}>
								{article().title}
							</a>
							<div class="text-xs text-lighter">
								{t("common:articles.by", {
									author: authorList().format(
										article().authors.map((author) => author.name),
									),
								})}{" "}
								•{" "}
								<LocaleTime
									inline
									date={article().date}
									options={ARTICLE_DATE_FORMAT}
								/>
							</div>
						</li>
					)}
				</For>
			</ul>
		</Main>
	);
}
