import { dynamic, type JSX } from "@solidjs/web";
import { children, createSignal, For, onSettled } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { EmptyState } from "~/components/EmptyState";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import {
	ArrowUpFromLine,
	CircleCheck,
	Clock,
	Heart,
	type LucideIcon,
	UserCheck,
} from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import * as NavigationProgress from "~/components/layout/navigation-progress";
import { Pagination } from "~/components/Pagination";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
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
type InboxParams = SearchParamsValues<
	(typeof helpdeskInboxSearchParams)["shape"]
>;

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
export function HelpdeskInbox(props: {
	inbox: InboxData;
	/** The helpdesk's categories, for the filter. */
	categories: readonly HelpdeskCategory[];
	/** Channel that broadcasts the inbox's changes. */
	channel: string;
	/** List items shown above the open posts while no category is picked, counted as open, e.g. a tournament's TO requests. */
	pinned?: JSX.Element;
	/** How many items `pinned` has. */
	pinnedCount?: number;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const [params, setParams] = useSearchParamsTyped(helpdeskInboxSearchParams);
	const pinned = children(() => props.pinned);
	let layoutElement: HTMLDivElement | undefined;
	let listElement: HTMLDivElement | undefined;
	let detailElement: HTMLDivElement | undefined;
	// out of sight until measured, so a hidden detail never reads its post's messages
	const [isDetailShown, setIsDetailShown] = createSignal(false);

	useTopicRevalidation(() => props.channel);

	const pagination = useSearchParamPagination({
		definition: helpdeskInboxSearchParams,
		currentPage: () => props.inbox.currentPage,
		pagesCount: () => props.inbox.pagesCount,
		scrollTarget: () => listElement,
	});

	const pinnedCount = () => props.pinnedCount ?? 0;
	const showsPinned = () =>
		props.inbox.status === "OPEN" && !props.inbox.category && pinnedCount() > 0;
	const isEmpty = () => props.inbox.posts.length === 0 && !showsPinned();
	// the chips switch at once, the posts only when the new tab's data arrives
	const isLoadingOtherPosts = () =>
		params().status !== props.inbox.status ||
		params().category !== props.inbox.category;
	// likewise the picked post is marked at once, its detail only replaced when its data arrives
	const shownPostId = () => props.inbox.selectedPost?.post.id;
	const pickedPostId = () => params().post ?? shownPostId();
	// an empty detail (e.g. a post of another helpdesk picked by its id) has no load to wait for
	const isLoadingOtherDetail = () =>
		shownPostId() !== undefined &&
		(isLoadingOtherPosts() || pickedPostId() !== shownPostId());

	// the detail hides by a container query, which only the DOM can tell
	onSettled(() => {
		const layout = layoutElement;
		const detail = detailElement;
		if (!layout || !detail) return;

		const update = () =>
			setIsDetailShown(getComputedStyle(detail).display !== "none");
		update();
		const observer = new ResizeObserver(update);
		observer.observe(layout);

		return () => observer.disconnect();
	});

	// the dimmed detail shows the load, the site-wide loading bar would only repeat it
	const showOtherPosts = (
		filter: Partial<Pick<InboxParams, "status" | "category">>,
	) => {
		if (isDetailShown() && props.inbox.selectedPost) {
			NavigationProgress.claim();
		}
		setParams(filter);
	};

	const selectPost = (event: MouseEvent, postId: number) => {
		const opensInNewTab =
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey;
		if (opensInNewTab || !isDetailShown()) return;

		event.preventDefault();
		// no navigation to claim
		if (postId === params().post) return;

		// the marked card and the dimmed detail show the load, the site-wide loading bar would only repeat it
		NavigationProgress.claim();
		setParams({ post: postId });
	};

	return (
		<div class={styles.inbox}>
			<div ref={layoutElement} class={styles.layout}>
				<div ref={listElement} class={styles.list}>
					<SendouChipRadioGroup
						wrap
						aria-label={t("helpdesk:inbox.statusFilter")}
					>
						<For each={STATUS_CHIPS}>
							{(chip) => {
								const Icon = dynamic(() => chip.icon);

								return (
									<SendouChipRadio
										name="helpdeskInboxStatus"
										value={chip.status}
										checked={params().status === chip.status}
										onChange={() => showOtherPosts({ status: chip.status })}
									>
										<span class={styles.statusChip}>
											<Icon size={14} aria-hidden="true" />
											{t(`helpdesk:inbox.status.${chip.status}`)}
											<span class={styles.statusCount}>
												{props.inbox.counts[chip.status] +
													(chip.status === "OPEN" ? pinnedCount() : 0)}
											</span>
										</span>
									</SendouChipRadio>
								);
							}}
						</For>
					</SendouChipRadioGroup>
					<div class={styles.filter}>
						<Label for="helpdeskInboxCategory">
							{t("helpdesk:inbox.category")}
						</Label>
						<select
							id="helpdeskInboxCategory"
							value={params().category ?? ""}
							onChange={(event) =>
								showOtherPosts({
									category: event.currentTarget.value
										? (event.currentTarget.value as HelpdeskCategory)
										: null,
								})
							}
						>
							<option value="" selected={!params().category}>
								{t("helpdesk:inbox.allCategories")}
							</option>
							<For each={props.categories}>
								{(category) => (
									<option
										value={category}
										selected={params().category === category}
									>
										{t(`helpdesk:categories.${category}.name`)}
									</option>
								)}
							</For>
						</select>
					</div>
					{isEmpty() && isLoadingOtherPosts() ? null : isEmpty() ? (
						<EmptyState>
							{t(`helpdesk:inbox.empty.${props.inbox.status}`)}
						</EmptyState>
					) : (
						<ul
							class={styles.cards}
							aria-busy={isLoadingOtherPosts() ? "true" : "false"}
							data-testid="helpdesk-inbox-posts"
						>
							{showsPinned() ? pinned() : null}
							<For each={props.inbox.posts} keyed={(post) => post.id}>
								{(post) => (
									<li>
										<PostCard
											post={post()}
											isSelected={post().id === pickedPostId()}
											isDetailShown={isDetailShown()}
											onClick={(event) => selectPost(event, post().id)}
										/>
									</li>
								)}
							</For>
						</ul>
					)}
					{props.inbox.pagesCount > 1 ? (
						<div class={styles.pagination}>
							<Pagination
								currentPage={pagination.currentPage()}
								pagesCount={pagination.pagesCount()}
								nextPage={pagination.nextPage}
								previousPage={pagination.previousPage}
								setPage={pagination.setPage}
							/>
						</div>
					) : null}
				</div>
				<div
					ref={detailElement}
					class={[styles.detail, { "loading-dimmed": isLoadingOtherDetail() }]}
					aria-busy={isLoadingOtherDetail() ? "true" : "false"}
					data-testid="helpdesk-inbox-detail"
				>
					<For
						each={props.inbox.selectedPost ? [props.inbox.selectedPost] : []}
						keyed={(detail) => detail.post.id}
					>
						{(detail) => (
							<HelpdeskPostDetail
								detail={detail()}
								isOutOfSight={!isDetailShown()}
							/>
						)}
					</For>
				</div>
			</div>
		</div>
	);
}

function PostCard(props: {
	post: InboxPost;
	/** Marked as the post beside the list, hidden by the same container query as the detail so it shows from the server render on. */
	isSelected: boolean;
	isDetailShown: boolean;
	onClick: (event: MouseEvent) => void;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const formatDistanceToNow = useFormatDistanceToNow();
	// the selected post's messages are read as they are shown beside the list
	const unreadCount = () =>
		(props.isSelected && props.isDetailShown) ||
		props.post.status === "RESOLVED"
			? 0
			: props.post.unreadCount;

	return (
		<a
			href={helpdeskPostPageOf(props.post)}
			onClick={(event) => props.onClick(event)}
			class={[styles.card, { [styles.selected]: props.isSelected }]}
			aria-current={
				props.isSelected && props.isDetailShown ? "true" : undefined
			}
			data-testid="helpdesk-inbox-post"
		>
			<div class={styles.cardHeader}>
				<HelpdeskCategoryIcon category={props.post.category} size="sm" />
				<span class={styles.cardTitle}>
					{t(`helpdesk:categories.${props.post.category}.name`)}
				</span>
				<span class={styles.age}>
					{formatDistanceToNow(props.post.createdAt, { addSuffix: true })}
				</span>
			</div>
			<div class={styles.requester}>
				<Avatar user={props.post.author} size="xxxs" />
				<span class={styles.username}>{props.post.author.username}</span>
			</div>
			{props.post.message ? (
				<p class={styles.message}>{props.post.message}</p>
			) : null}
			<div class={styles.cardFooter}>
				{props.post.status === "RESOLVED" ? (
					<HelpdeskPostStatusBadge
						status={props.post.status}
						outcome={props.post.outcome}
					/>
				) : props.post.assignedUser ? (
					<span class={styles.assignee}>
						<Avatar user={props.post.assignedUser} size="xxxs" />
						{props.post.assignedUser.username}
					</span>
				) : (
					<span class={styles.unassigned}>
						{t("helpdesk:handler.unassigned")}
					</span>
				)}
				{props.post.isBySupporter ? (
					<span class={styles.supporter}>
						<Heart size={12} fill="currentColor" aria-hidden="true" />
						{t("helpdesk:post.supporter")}
					</span>
				) : null}
				{props.post.isEscalated && props.post.status !== "RESOLVED" ? (
					<span class={styles.escalated}>
						<ArrowUpFromLine size={12} aria-hidden="true" />
						{t("helpdesk:post.escalated")}
					</span>
				) : null}
				{unreadCount() > 0 ? (
					<span class={styles.unread}>
						{t("helpdesk:inbox.unread", { count: unreadCount() })}
					</span>
				) : null}
			</div>
		</a>
	);
}
