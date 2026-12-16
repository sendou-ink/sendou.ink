import { For } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	HelpdeskCategory,
	HelpdeskOutcome,
	HelpdeskPostStatus,
} from "../helpdesk-constants";
import { helpdeskPostPageOf } from "../helpdesk-urls";
import { HelpdeskCategoryIcon } from "./HelpdeskCategoryIcon";
import { HelpdeskListLink } from "./HelpdeskListLink";
import styles from "./HelpdeskPostList.module.css";
import { HelpdeskPostStatusBadge } from "./HelpdeskPostStatusBadge";

interface ListedPost {
	id: number;
	tournamentId: number | null;
	/** Shown next to the category, for lists mixing helpdesks. */
	tournamentName?: string | null;
	category: HelpdeskCategory;
	message: string | null;
	status: HelpdeskPostStatus;
	outcome: HelpdeskOutcome | null;
}

/** A requester's posts, open ones and past ones under their own headings. */
export function HelpdeskPostList(props: { posts: ListedPost[] }) {
	const { t } = useTranslation(["helpdesk"]);

	const openPosts = () =>
		props.posts.filter((post) => post.status !== "RESOLVED");
	const pastPosts = () =>
		props.posts.filter((post) => post.status === "RESOLVED");

	return (
		<>
			{openPosts().length > 0 ? (
				<section class="stack sm">
					<h2 class={styles.heading}>{t("helpdesk:list.open")}</h2>
					<PostList posts={openPosts()} />
				</section>
			) : null}
			{pastPosts().length > 0 ? (
				<section class="stack sm">
					<h2 class={styles.heading}>{t("helpdesk:list.past")}</h2>
					<PostList posts={pastPosts()} />
				</section>
			) : null}
		</>
	);
}

function PostList(props: { posts: ListedPost[] }) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<ul class={styles.list}>
			<For each={props.posts} keyed={(post) => post.id}>
				{(post) => (
					<li>
						<HelpdeskListLink
							to={helpdeskPostPageOf(post())}
							icon={
								<HelpdeskCategoryIcon category={post().category} size="sm" />
							}
							title={
								post().tournamentName
									? `${t(`helpdesk:categories.${post().category}.name`)} · ${post().tournamentName}`
									: t(`helpdesk:categories.${post().category}.name`)
							}
							subtitle={post().message}
							end={
								<HelpdeskPostStatusBadge
									status={post().status}
									outcome={post().outcome}
									isTournament={post().tournamentId !== null}
									iconOnly
								/>
							}
						/>
					</li>
				)}
			</For>
		</ul>
	);
}
