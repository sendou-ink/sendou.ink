// twin-of: a.tsx@9f9b0535ea74

import { For } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { ARTICLES_MAIN_PAGE, articlePage, navIconUrl } from "~/utils/urls";
import { metaTags, ogPageImage } from "../../../utils/remix";
import type { loader } from "../loaders/a.server";
import styles from "./a.module.css";

export const handle: SendouRouteHandle = {
	breadcrumb: () => ({
		imgPath: navIconUrl("articles"),
		href: ARTICLES_MAIN_PAGE,
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Articles",
		ogTitle: "Splatoon articles",
		description:
			"Articles about the competitive side of Splatoon. Written by various community members.",
		image: ogPageImage("articles"),
		location: args.location,
	});
};

export default function ArticlesMainPage() {
	const { t, i18n } = useTranslation(["common"]);
	const data = useLoaderData<typeof loader>();

	return (
		<Main class="stack lg">
			<ul class={styles.list}>
				<For each={data.articles} keyed={(article) => article.title}>
					{(article) => (
						<li>
							<a href={articlePage(article().slug)} class={styles.title}>
								{article().title}
							</a>
							<div class="text-xs text-lighter">
								{t("common:articles.by", {
									author: new Intl.ListFormat(i18n.language, {
										style: "short",
									}).format(article().authors.map((a) => a.name)),
								})}{" "}
								•{" "}
								<LocaleTime
									inline
									date={new Date(article().date)}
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
						</li>
					)}
				</For>
			</ul>
		</Main>
	);
}
