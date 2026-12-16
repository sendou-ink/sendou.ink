import clsx from "clsx";
import {
	ArrowUpFromLine,
	CircleCheck,
	Clock,
	Heart,
	type LucideIcon,
	UserCheck,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar } from "~/components/Avatar";
import { EmptyState } from "~/components/EmptyState";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { Label } from "~/components/Label";
import * as NavigationProgress from "~/components/layout/navigation-progress";
import { Pagination } from "~/components/Pagination";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import type * as HelpdeskInboxServer from "../HelpdeskInbox.server";
import type {
	HelpdeskCategory,
	HelpdeskPostStatus,
} from "../helpdesk-constants";
import { helpdeskInboxSearchParams } from "../helpdesk-search-params";
import { helpdeskPostPageOf } from "../helpdesk-urls";
import { HelpdeskCategoryIcon } from "./HelpdeskCategoryIcon";
import styles from "./HelpdeskInbox.module.css";
import { HelpdeskPostDetail } from "./HelpdeskPostDetail";
import { HelpdeskPostStatusBadge } from "./HelpdeskPostStatusBadge";

type InboxData = Awaited<ReturnType<typeof HelpdeskInboxServer.load>>;
type InboxPost = InboxData["posts"][number];

const STATUS_CHIPS: Array<{ status: HelpdeskPostStatus; icon: LucideIcon }> = [
	{ status: "OPEN", icon: Clock },
	{ status: "ASSIGNED", icon: UserCheck },
	{ status: "RESOLVED", icon: CircleCheck },
];

/**
 * A helpdesk's inbox for its handlers: the posts of a status tab beside the post the URL names, the
 * first one until another is picked. Where the detail doesn't fit beside the list, picking a post opens
 * its own page instead.
 */
export function HelpdeskInbox({
	inbox,
	categories,
	channel,
	pinned = [],
}: {
	inbox: InboxData;
	/** The helpdesk's categories, for the filter. */
	categories: readonly HelpdeskCategory[];
	/** Channel that broadcasts the inbox's changes. */
	channel: string;
	/** Cards listed above the open posts while no category is picked, counted as open, e.g. a tournament's TO requests. */
	pinned?: Array<{ key: string; card: React.ReactNode }>;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const [params, setParams] = useSearchParamsTyped(helpdeskInboxSearchParams);
	const layoutRef = React.useRef<HTMLDivElement>(null);
	const listRef = React.useRef<HTMLDivElement>(null);
	const detailRef = React.useRef<HTMLDivElement>(null);
	// out of sight until measured, so a hidden detail never reads its post's messages
	const [isDetailShown, setIsDetailShown] = React.useState(false);

	useTopicRevalidation(channel);

	const pagination = useSearchParamPagination({
		definition: helpdeskInboxSearchParams,
		currentPage: inbox.currentPage,
		pagesCount: inbox.pagesCount,
		scrollTargetRef: listRef,
	});

	const shownPinned = inbox.status === "OPEN" && !inbox.category ? pinned : [];
	const isEmpty = inbox.posts.length === 0 && shownPinned.length === 0;
	// the chips switch at once, the posts only when the new tab's data arrives
	const isLoadingOtherPosts =
		params.status !== inbox.status || params.category !== inbox.category;
	// likewise the picked post is marked at once, its detail only replaced when its data arrives
	const shownPostId = inbox.selectedPost?.post.id;
	const pickedPostId = params.post ?? shownPostId;
	// an empty detail (e.g. a post of another helpdesk picked by its id) has no load to wait for
	const isLoadingOtherDetail =
		shownPostId !== undefined &&
		(isLoadingOtherPosts || pickedPostId !== shownPostId);

	// the detail hides by a container query, which only the DOM can tell
	React.useEffect(() => {
		const layout = layoutRef.current;
		const detail = detailRef.current;
		if (!layout || !detail) return;

		const update = () =>
			setIsDetailShown(getComputedStyle(detail).display !== "none");
		update();
		const observer = new ResizeObserver(update);
		observer.observe(layout);

		return () => observer.disconnect();
	}, []);

	// the dimmed detail shows the load, the site-wide loading bar would only repeat it
	const showOtherPosts = (
		filter: Partial<Pick<typeof params, "status" | "category">>,
	) => {
		if (isDetailShown && inbox.selectedPost) NavigationProgress.claim();
		setParams(filter);
	};

	const selectPost = (event: React.MouseEvent, postId: number) => {
		const opensInNewTab =
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey;
		if (opensInNewTab || !isDetailShown) return;

		event.preventDefault();
		// no navigation to claim
		if (postId === params.post) return;

		// the marked card and the dimmed detail show the load, the site-wide loading bar would only repeat it
		NavigationProgress.claim();
		setParams({ post: postId });
	};

	return (
		<div className={styles.inbox}>
			<div ref={layoutRef} className={styles.layout}>
				<div ref={listRef} className={styles.list}>
					<SendouChipRadioGroup
						wrap
						aria-label={t("helpdesk:inbox.statusFilter")}
					>
						{STATUS_CHIPS.map(({ status, icon: Icon }) => (
							<SendouChipRadio
								key={status}
								name="helpdeskInboxStatus"
								value={status}
								checked={params.status === status}
								onChange={() => showOtherPosts({ status })}
							>
								<span className={styles.statusChip}>
									<Icon size={14} aria-hidden />
									{t(`helpdesk:inbox.status.${status}`)}
									<span className={styles.statusCount}>
										{inbox.counts[status] +
											(status === "OPEN" ? pinned.length : 0)}
									</span>
								</span>
							</SendouChipRadio>
						))}
					</SendouChipRadioGroup>
					<div className={styles.filter}>
						<Label htmlFor="helpdeskInboxCategory">
							{t("helpdesk:inbox.category")}
						</Label>
						<select
							id="helpdeskInboxCategory"
							value={params.category ?? ""}
							onChange={(event) =>
								showOtherPosts({
									category: event.target.value
										? (event.target.value as HelpdeskCategory)
										: null,
								})
							}
						>
							<option value="">{t("helpdesk:inbox.allCategories")}</option>
							{categories.map((category) => (
								<option key={category} value={category}>
									{t(`helpdesk:categories.${category}.name`)}
								</option>
							))}
						</select>
					</div>
					{isEmpty && isLoadingOtherPosts ? null : isEmpty ? (
						<EmptyState>{t(`helpdesk:inbox.empty.${inbox.status}`)}</EmptyState>
					) : (
						<ul
							className={styles.cards}
							aria-busy={isLoadingOtherPosts}
							data-testid="helpdesk-inbox-posts"
						>
							{shownPinned.map(({ key, card }) => (
								<li key={key}>{card}</li>
							))}
							{inbox.posts.map((post) => (
								<li key={post.id}>
									<PostCard
										post={post}
										isSelected={post.id === pickedPostId}
										isDetailShown={isDetailShown}
										onClick={(event) => selectPost(event, post.id)}
									/>
								</li>
							))}
						</ul>
					)}
					{inbox.pagesCount > 1 ? (
						<div className={styles.pagination}>
							<Pagination {...pagination} />
						</div>
					) : null}
				</div>
				<div
					ref={detailRef}
					className={clsx(styles.detail, {
						"loading-dimmed": isLoadingOtherDetail,
					})}
					aria-busy={isLoadingOtherDetail}
					data-testid="helpdesk-inbox-detail"
				>
					{inbox.selectedPost ? (
						<HelpdeskPostDetail
							key={inbox.selectedPost.post.id}
							detail={inbox.selectedPost}
							isOutOfSight={!isDetailShown}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
}

function PostCard({
	post,
	isSelected,
	isDetailShown,
	onClick,
}: {
	post: InboxPost;
	/** Marked as the post beside the list, hidden by the same container query as the detail so it shows from the server render on. */
	isSelected: boolean;
	isDetailShown: boolean;
	onClick: (event: React.MouseEvent) => void;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const formatDistanceToNow = useFormatDistanceToNow();
	const { status } = post;
	// the selected post's messages are read as they are shown beside the list
	const unreadCount =
		(isSelected && isDetailShown) || status === "RESOLVED"
			? 0
			: post.unreadCount;

	return (
		<Link
			to={helpdeskPostPageOf(post)}
			onClick={onClick}
			className={clsx(styles.card, { [styles.selected]: isSelected })}
			aria-current={isSelected && isDetailShown ? "true" : undefined}
			data-testid="helpdesk-inbox-post"
		>
			<div className={styles.cardHeader}>
				<HelpdeskCategoryIcon category={post.category} size="sm" />
				<span className={styles.cardTitle}>
					{t(`helpdesk:categories.${post.category}.name`)}
				</span>
				<span className={styles.age}>
					{formatDistanceToNow(post.createdAt, { addSuffix: true })}
				</span>
			</div>
			<div className={styles.requester}>
				<Avatar user={post.author} size="xxxs" />
				<span className={styles.username}>{post.author.username}</span>
			</div>
			{post.message ? <p className={styles.message}>{post.message}</p> : null}
			<div className={styles.cardFooter}>
				{status === "RESOLVED" ? (
					<HelpdeskPostStatusBadge status={status} outcome={post.outcome} />
				) : post.assignedUser ? (
					<span className={styles.assignee}>
						<Avatar user={post.assignedUser} size="xxxs" />
						{post.assignedUser.username}
					</span>
				) : (
					<span className={styles.unassigned}>
						{t("helpdesk:handler.unassigned")}
					</span>
				)}
				{post.isBySupporter ? (
					<span className={styles.supporter}>
						<Heart size={12} fill="currentColor" aria-hidden />
						{t("helpdesk:post.supporter")}
					</span>
				) : null}
				{post.isEscalated && status !== "RESOLVED" ? (
					<span className={styles.escalated}>
						<ArrowUpFromLine size={12} aria-hidden />
						{t("helpdesk:post.escalated")}
					</span>
				) : null}
				{unreadCount > 0 ? (
					<span className={styles.unread}>
						{t("helpdesk:inbox.unread", { count: unreadCount })}
					</span>
				) : null}
			</div>
		</Link>
	);
}
