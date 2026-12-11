// twin-of: FeedItemCard.tsx@9b49b0f58f57
import { useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { isDeepEqual } from "remeda";
import {
	children,
	createEffect,
	createMemo,
	createSignal,
	Show,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import { toastQueue } from "~/components/elements/Toast";
import { WithTriggerProps } from "~/components/elements/Trigger";
import { Image } from "~/components/Image";
import {
	Calculator,
	EyeOff,
	Heart,
	type LucideIcon,
	MessageCircle,
	MessageSquareHeart,
	Repeat,
	Share,
	ThumbsUp,
	TriangleAlert,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { sendFriendRequestBaseSchema } from "~/features/friends/friends-schemas";
import { useIsStandalone } from "~/features/front-page/components/PWAInstallBanner";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { FRIENDS_PAGE, navIconUrl } from "~/utils/urls";
import type { FeedItem } from "../core/FeedItems.server";
import type { FeedItemInteractions } from "../core/FeedPage.server";
import type { ScoreBreakdown } from "../core/FeedRanking";
import {
	FEED_CATEGORIES,
	FEED_FEEDBACK_COMMENT_MAX_LENGTH,
	FEED_FEEDBACK_KINDS,
	FEED_ITEM_TYPES,
	type FeedFeedbackKind,
	type FeedItemTypeDefinition,
	type FeedRelation,
} from "../feed-constants";
import { feedItemActionSchema } from "../feed-schemas";
import { type FeedItemPageState, feedItemPage } from "../feed-urls";
import { communityItemContent } from "./CommunityItems";
import { creatorItemContent } from "./CreatorItems";
import styles from "./FeedItemCard.module.css";
import { durationText, relativeTime } from "./FeedParts";
import { playItemContent } from "./PlayItems";
import { teamItemContent } from "./TeamItems";
import { tournamentItemContent } from "./TournamentItems";

export interface FeedItemContent {
	avatar: JSX.Element;
	line: JSX.Element;
	body: JSX.Element;
	/** What a notice post opens when clicked, see `isNotice` */
	href?: string;
	/** Something the viewer can do right from the post */
	action?: FeedPostAction;
}

type FeedPostAction = { type: "SEND_FRIEND_REQUEST"; userId: number };

const POST_ACTION_LABELS: Record<
	FeedPostAction["type"],
	{ label: string; doneLabel: string }
> = {
	SEND_FRIEND_REQUEST: {
		label: "Add friend",
		doneLabel: "Friend request sent",
	},
};

const FEED_FEEDBACK_OPTIONS: Record<
	FeedFeedbackKind,
	{ label: string; icon: LucideIcon; thanks: (typeName: string) => string }
> = {
	NOT_INTERESTING: {
		label: "Not interesting",
		icon: EyeOff,
		thanks: (typeName) => `You'll see fewer "${typeName}" posts.`,
	},
	TOO_OFTEN: {
		label: "Shows up too often",
		icon: Repeat,
		thanks: (typeName) => `"${typeName}" posts will show up less often.`,
	},
	MORE_LIKE_THIS: {
		label: "More like this",
		icon: ThumbsUp,
		thanks: (typeName) => `You'll see more "${typeName}" posts.`,
	},
	WRONG: {
		label: "Something's wrong with it",
		icon: TriangleAlert,
		thanks: () => "We'll take a look at what went wrong.",
	},
};

const FROM_FEED_STATE: FeedItemPageState = { fromFeed: true };
const FROM_FEED_STATE_ATTRIBUTE = JSON.stringify(FROM_FEED_STATE);

const INTERACTIVE_SELECTOR =
	"a, button, input, label, [role='menuitem'], [role='dialog']";

export function FeedItemCard(props: {
	item: FeedItem;
	now: number;
	interactions: FeedItemInteractions;
	/** Whose feed the post is from, the share link shows it as they see it */
	sharerId: number;
	/** Post page the card opens when clicked, none when already on it */
	href?: string;
	/** Shown at the end of the header line, e.g. a back link on the post page */
	headerAction?: JSX.Element;
	/** Ranking score breakdown, shown in a popover */
	score?: ScoreBreakdown | null;
}) {
	const navigate = useNavigate();
	const definition = (): FeedItemTypeDefinition =>
		FEED_ITEM_TYPES[props.item.type];
	const source = () =>
		definition().feature ??
		FEED_CATEGORIES.find((c) => c.id === definition().category)!;
	// a revalidation hands over equal but new item objects, rebuilding the post only when the data changed
	const item = createMemo(() => props.item, { equals: isDeepEqual });
	const content = createMemo(() => itemContent(item(), () => props.now));
	const headerAction = children(() => props.headerAction);
	const [feedback, setFeedback] = createSignal<FeedFeedbackKind | null>(null);
	const [isDismissed, setIsDismissed] = createSignal(false);
	const isStandalone = useIsStandalone();
	const { submit } = useActionSubmit(feedItemActionSchema, {
		get action() {
			return feedItemPage(props.item.id);
		},
	});

	const openHref = () => (definition().isNotice ? content().href : props.href);
	const isOpenedFromFeed = () => !definition().isNotice;

	const isShown = () =>
		!(definition().isHiddenInPwa && isStandalone()) && !isDismissed();

	const sendFeedback = (kind: FeedFeedbackKind, comment: string | null) => {
		setFeedback(kind);
		submit("FEEDBACK", { itemAt: props.item.at, kind, comment });
	};

	const openPost = (event: MouseEvent & { currentTarget: HTMLElement }) => {
		const href = openHref();
		if (!href) return;

		const target = event.target as HTMLElement;
		const isOwnClick =
			event.currentTarget.contains(target) &&
			!target.closest(INTERACTIVE_SELECTOR);
		const isSelectingText = Boolean(window.getSelection()?.toString());
		if (!isOwnClick || isSelectingText) return;

		navigate(href, {
			state: isOpenedFromFeed() ? FROM_FEED_STATE : undefined,
		});
	};

	return (
		<Show when={isShown()}>
			<Show
				when={feedback()}
				fallback={
					<article
						class={[
							styles.post,
							{
								[styles.postLinked]: Boolean(openHref()),
								[styles.postNotice]: definition().isNotice,
							},
						]}
						onClick={openPost}
					>
						<div class={styles.avatar}>{content().avatar}</div>
						<div class={styles.main}>
							<div class={styles.meta}>
								<Image
									path={navIconUrl(source().navIcon)}
									alt=""
									size={16}
									containerClassName={styles.metaIcon}
								/>
								<span class={styles.community}>{source().label}</span>
								<span aria-hidden="true">·</span>
								{openHref() ? (
									<a
										href={openHref()}
										state={
											isOpenedFromFeed() ? FROM_FEED_STATE_ATTRIBUTE : undefined
										}
										class={styles.time}
									>
										{relativeTime(props.item.at, props.now)}
									</a>
								) : (
									<span>{relativeTime(props.item.at, props.now)}</span>
								)}
								<div class={styles.metaEnd}>
									{props.score ? (
										<ScorePopover
											score={props.score}
											definition={definition()}
											relation={props.item.relation}
										/>
									) : null}
									<FeedbackMenu
										onFeedback={(kind) => sendFeedback(kind, null)}
									/>
									{headerAction() ? (
										<div class={styles.headerAction}>{headerAction()}</div>
									) : null}
								</div>
							</div>
							<p class={styles.text}>{content().line}</p>
							{content().body ? (
								<div class={styles.body}>{content().body}</div>
							) : null}
							{content().action ? (
								<PostAction action={content().action!} />
							) : null}
							{definition().isNotice ? null : (
								<PostActions
									itemId={props.item.id}
									interactions={props.interactions}
									sharerId={props.sharerId}
									href={props.href}
								/>
							)}
						</div>
					</article>
				}
			>
				{(kind) => (
					<FeedbackPanel
						thanks={FEED_FEEDBACK_OPTIONS[kind()].thanks(definition().name)}
						onSendComment={(comment) => sendFeedback(kind(), comment)}
						onUndo={() => {
							setFeedback(null);
							submit("DELETE_FEEDBACK", { itemAt: props.item.at });
						}}
						onDismiss={() => setIsDismissed(true)}
					/>
				)}
			</Show>
		</Show>
	);
}

function PostAction(props: { action: FeedPostAction }) {
	const user = useUser();
	const { submit, state } = useActionSubmit(sendFriendRequestBaseSchema, {
		action: FRIENDS_PAGE,
	});
	const [isSent, setIsSent] = createSignal(false);
	const isDone = () => isSent() && state() === "idle";
	const labels = () => POST_ACTION_LABELS[props.action.type];

	return (
		<Show when={user()}>
			<SendouButton
				size="small"
				variant={isDone() ? "outlined" : undefined}
				isDisabled={isSent()}
				onClick={() => {
					setIsSent(true);
					submit("SEND_REQUEST", { userId: props.action.userId });
				}}
				class={styles.postAction}
			>
				{isDone() ? labels().doneLabel : labels().label}
			</SendouButton>
		</Show>
	);
}

function PostActions(props: {
	itemId: string;
	interactions: FeedItemInteractions;
	sharerId: number;
	href?: string;
}) {
	const user = useUser();
	const { submit, fetcher } = useActionSubmit(feedItemActionSchema, {
		get action() {
			return feedItemPage(props.itemId);
		},
	});
	const [pendingAction, setPendingAction] = createSignal<
		"REACT" | "UNREACT" | null
	>(null);
	createEffect(
		() => fetcher.state(),
		(state) => {
			if (state === "idle") setPendingAction(null);
		},
	);

	const isReacted = () => {
		const pending = pendingAction();
		return pending ? pending === "REACT" : props.interactions.isReacted;
	};
	const count = () =>
		props.interactions.reactionCount -
		(props.interactions.isReacted ? 1 : 0) +
		(isReacted() ? 1 : 0);
	const commentCount = () => props.interactions.commentCount;

	const share = async () => {
		const url = new URL(
			feedItemPage(props.itemId, {
				sharedBy: props.sharerId,
				token: props.interactions.shareToken,
			}),
			window.location.origin,
		).toString();

		if (navigator.share) {
			try {
				await navigator.share({ url });
			} catch {}
			return;
		}

		try {
			await navigator.clipboard.writeText(url);
			toastQueue.add(
				{ message: "Link copied", variant: "success" },
				{ timeout: 3000 },
			);
		} catch {}
	};

	return (
		<footer class={styles.actions}>
			{props.href ? (
				<a
					href={props.href}
					state={FROM_FEED_STATE_ATTRIBUTE}
					class={styles.action}
					aria-label="Comments"
				>
					<MessageCircle size={17} />
					{commentCount() > 0 ? commentCount() : null}
				</a>
			) : (
				<span class={[styles.action, styles.actionStatic]}>
					<MessageCircle size={17} />
					{commentCount() > 0 ? commentCount() : null}
				</span>
			)}
			<button
				type="button"
				class={[styles.action, { [styles.reacted]: isReacted() }]}
				aria-label="Booyah"
				aria-pressed={isReacted() ? "true" : "false"}
				disabled={!user()}
				onClick={() => {
					const action = isReacted() ? "UNREACT" : "REACT";
					setPendingAction(action);
					submit(action);
				}}
			>
				<Heart size={17} fill={isReacted() ? "currentColor" : "none"} />
				{count() > 0 ? count() : null}
			</button>
			<button
				type="button"
				class={styles.action}
				aria-label="Share"
				onClick={share}
			>
				<Share size={17} />
			</button>
		</footer>
	);
}

function FeedbackMenu(props: { onFeedback: (kind: FeedFeedbackKind) => void }) {
	return (
		<SendouMenu
			placement="bottom end"
			trigger={
				<WithTriggerProps>
					{(trigger) => (
						<button
							type="button"
							class={styles.feedbackTrigger}
							aria-label="Feedback"
							{...trigger}
						>
							<MessageSquareHeart size={14} />
							<span class={styles.feedbackLabel}>Feedback</span>
						</button>
					)}
				</WithTriggerProps>
			}
		>
			{FEED_FEEDBACK_KINDS.map((kind) => {
				const Icon = FEED_FEEDBACK_OPTIONS[kind].icon;

				return (
					<SendouMenuItem
						icon={<Icon />}
						onAction={() => props.onFeedback(kind)}
					>
						{FEED_FEEDBACK_OPTIONS[kind].label}
					</SendouMenuItem>
				);
			})}
		</SendouMenu>
	);
}

function FeedbackPanel(props: {
	thanks: string;
	onSendComment: (comment: string) => void;
	onUndo: () => void;
	onDismiss: () => void;
}) {
	const [comment, setComment] = createSignal("");
	const [isSent, setIsSent] = createSignal(false);

	return (
		<article class={[styles.post, styles.postFeedback]}>
			<MessageSquareHeart size={20} class={styles.feedbackIcon} />
			<div class={styles.feedbackText}>
				<b>Thanks for the feedback.</b> {props.thanks}
			</div>
			<SendouButton size="small" variant="outlined" onClick={props.onUndo}>
				Undo
			</SendouButton>
			<div class={styles.feedbackComment}>
				{isSent() ? (
					<p class={styles.feedbackSent}>
						Comment sent. It helps us make the feed better!
					</p>
				) : (
					<textarea
						class={styles.feedbackCommentInput}
						value={comment()}
						maxlength={FEED_FEEDBACK_COMMENT_MAX_LENGTH}
						placeholder="Anything else? Tell us what you think about this post or the feed in general (optional)"
						aria-label="Feedback comment"
						onInput={(event) => setComment(event.currentTarget.value)}
					/>
				)}
				<div class={styles.feedbackActions}>
					{isSent() ? null : (
						<SendouButton
							size="small"
							isDisabled={!comment().trim()}
							onClick={() => {
								props.onSendComment(comment().trim());
								setIsSent(true);
							}}
						>
							Send
						</SendouButton>
					)}
					<SendouButton
						size="small"
						variant="outlined"
						onClick={props.onDismiss}
					>
						Dismiss
					</SendouButton>
				</div>
			</div>
		</article>
	);
}

function ScorePopover(props: {
	score: ScoreBreakdown;
	definition: FeedItemTypeDefinition;
	relation: FeedRelation | null;
}) {
	const rows = () => [
		{ label: "base", value: props.score.base, note: null },
		{ label: "weight", value: props.score.weight.toFixed(2), note: null },
		{
			label: "affinity",
			value: props.score.affinity,
			note: props.relation ? props.relation.toLowerCase() : "no relation",
		},
		{ label: "weapon", value: props.score.weaponAffinity, note: null },
		{
			label: "recency",
			value: props.score.recency.toFixed(2),
			note: `${durationText(props.score.ageHours * 3600)} old, half-life ${props.definition.halfLifeHours}h`,
		},
		{ label: "diversity", value: props.score.diversity.toFixed(2), note: null },
	];

	return (
		<SendouPopover
			placement="bottom end"
			trigger={
				<WithTriggerProps>
					{(trigger) => (
						<button type="button" class={styles.feedbackTrigger} {...trigger}>
							<Calculator size={14} />
							{props.score.total.toFixed(3)}
						</button>
					)}
				</WithTriggerProps>
			}
		>
			<div class={styles.math}>
				<b>{props.definition.name}</b>
				<table class={styles.mathTable}>
					<tbody>
						{rows().map((row, i) => (
							<tr>
								<td>{i === 0 ? null : "×"}</td>
								<td>{row.label}</td>
								<td>
									<b>{row.value}</b>
								</td>
								<td class="text-lighter">{row.note}</td>
							</tr>
						))}
						<tr>
							<td>=</td>
							<td>total</td>
							<td>
								<b>{props.score.total.toFixed(3)}</b>
							</td>
							<td />
						</tr>
					</tbody>
				</table>
			</div>
		</SendouPopover>
	);
}

function itemContent(item: FeedItem, now: () => number): FeedItemContent {
	return (
		playItemContent(item) ??
		tournamentItemContent(item, now) ??
		teamItemContent(item) ??
		creatorItemContent(item) ??
		communityItemContent(item, now) ?? {
			avatar: null,
			line: item.type,
			body: null,
		}
	);
}
