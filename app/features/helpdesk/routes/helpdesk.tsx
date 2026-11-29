import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton } from "~/components/elements/Button";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HelpdeskCategoryIcon } from "../components/HelpdeskCategoryIcon";
import { HelpdeskListLink } from "../components/HelpdeskListLink";
import { HelpdeskPostStatusBadge } from "../components/HelpdeskPostStatusBadge";
import { helpdeskNewPage, helpdeskPostPage } from "../helpdesk-urls";
import { loader } from "../loaders/helpdesk.server";
import styles from "./helpdesk.module.css";

export { loader };

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "Helpdesk", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function HelpdeskPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();

	const openPosts = data.posts.filter((post) => post.status !== "RESOLVED");
	const pastPosts = data.posts.filter((post) => post.status === "RESOLVED");

	return (
		<Main halfWidth className="stack lg">
			<div className={styles.header}>
				<PageHeader title={t("helpdesk:title")} />
				<LinkButton to={helpdeskNewPage()} icon={<Plus />} size="small">
					{t("helpdesk:newRequest")}
				</LinkButton>
			</div>
			{data.posts.length === 0 ? (
				// XXX: pass the helpdesk nav icon once the nav link step adds one
				<EmptyState>{t("helpdesk:list.empty")}</EmptyState>
			) : null}
			{openPosts.length > 0 ? (
				<section className="stack sm">
					<h2 className={styles.heading}>{t("helpdesk:list.open")}</h2>
					<PostList posts={openPosts} />
				</section>
			) : null}
			{pastPosts.length > 0 ? (
				<section className="stack sm">
					<h2 className={styles.heading}>{t("helpdesk:list.past")}</h2>
					<PostList posts={pastPosts} />
				</section>
			) : null}
		</Main>
	);
}

function PostList({
	posts,
}: {
	posts: ReturnType<typeof useLoaderData<typeof loader>>["posts"];
}) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<ul className={styles.list}>
			{posts.map((post) => (
				<li key={post.id}>
					<HelpdeskListLink
						to={helpdeskPostPage(post.id)}
						icon={<HelpdeskCategoryIcon category={post.category} size="sm" />}
						title={t(`helpdesk:categories.${post.category}.name`)}
						subtitle={post.message}
						end={
							<HelpdeskPostStatusBadge
								status={post.status}
								outcome={post.outcome}
								iconOnly
							/>
						}
					/>
				</li>
			))}
		</ul>
	);
}
