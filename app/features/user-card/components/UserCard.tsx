import { revalidate, useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	type Accessor,
	children,
	createContext,
	createEffect,
	createSignal,
	For,
	Loading,
	lazy,
	Match,
	onSettled,
	Show,
	Switch,
	useContext,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import {
	SendouAnchoredPopover,
	SendouPopover,
} from "~/components/elements/Popover";
import { toastQueue } from "~/components/elements/Toast";
import { WithTriggerProps } from "~/components/elements/Trigger";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Image, TierImage } from "~/components/Image";
import {
	BadgeCheck,
	Flag,
	Megaphone,
	NotebookPen,
	NotebookText,
	Pencil,
	Trash2,
	UserPlus,
	UserRoundCheck,
	VenetianMask,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { Placement } from "~/components/Placement";
import { useUser } from "~/features/auth/core/user";
import {
	acceptFriendRequestSchema,
	sendFriendRequestBaseSchema,
} from "~/features/friends/friends-schemas";
import { lfgSearchParams } from "~/features/lfg/lfg-search-params";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import type { XRankPlacementRegion } from "~/features/top-search/top-search-types";
import { userCardEditPage } from "~/features/user-card/user-card-urls";
import { MutualFriends } from "~/features/user-page/components/MutualFriends";
import { useFetcher } from "~/glue/fetcher";
import { useMatches } from "~/glue/matches";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useLayoutSize } from "~/hooks/useLayoutSize";
import { useRomanizedName } from "~/hooks/useRomanizedName";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { BrandId } from "~/modules/in-game-lists/types";
import { assertUnreachable } from "~/utils/types";
import {
	brandImageUrl,
	FRIENDS_PAGE,
	impersonateUrl,
	LFG_PAGE,
	navIconUrl,
	stageBannerImageUrl,
	userCardFriendshipPage,
	userCardNotePage,
	userCardPage,
	userPage,
} from "~/utils/urls";
import type { UserCardLoaderData } from "../routes/user-card.$id";
import type { UserCardFriendshipLoaderData } from "../routes/user-card.$id.friendship";
import { userCardFriendshipSearchParams } from "../user-card-search-params";
import type {
	UserCardData,
	UserCardFriendship,
	UserCardStat,
	UserCardsById,
} from "../user-card-types";
import styles from "./UserCard.module.css";

// lazy so the form stack (SendouForm, dnd-kit, search fields) stays out of every page that renders a user card
const AddPrivateNoteDialog = lazy(() => import("./AddPrivateNoteDialog"), {
	export: "AddPrivateNoteDialog",
});
const ReportUserDialog = lazy(
	() => import("~/features/user-report/components/ReportUserDialog"),
	{ export: "ReportUserDialog" },
);

const TENTATEK_BRAND_ID: BrandId = "B10";

const STAT_ORDER: Record<UserCardStat["type"], number> = {
	XP: 0,
	SEASON: 1,
	PLUS: 2,
	DIV: 3,
};

/**
 * The cards of a page whose data comes from queries, no loader (a query spreads
 * `UserCardRepository.findAllByUserIds` into its value): `UserCard`s below look theirs up here first.
 */
export const UserCardsContext = createContext<
	Accessor<UserCardsById | undefined>
>(() => undefined);

/**
 * Popover trigger showing the user's card. Data is resolved by `userId` from the closest `UserCardsContext` or
 * the route tree (a parent loader spread `{ userCards }`), or passed as `data`; without data `children` render plain,
 * unless `loadOnOpen` fetches it from `/user-card/:id` on the first press.
 * Friendship data is lazy-loaded from `/user-card/:id/friendship` on first open by a logged-in viewer.
 */
export function UserCard(props: {
	userId?: number;
	data?: UserCardData;
	/** Fetch and show the mutual friends row. Off by default. */
	withMutualFriends?: boolean;
	/** Fetch the card on the first press when no loader provides it, for data from API routes (the chat). */
	loadOnOpen?: boolean;
	/** Class of the trigger button. */
	class?: string;
	children: JSX.Element;
}) {
	const content = children(() => props.children);
	const lookedUpData = useUserCardData(() => props.userId);
	const data = () => props.data ?? lookedUpData();
	const cardUserId = () =>
		data()?.id ?? (props.loadOnOpen ? props.userId : undefined);

	// keyed so friendship state doesn't carry over to another user e.g. when navigating between user pages
	return (
		<Show when={cardUserId()} keyed fallback={content()}>
			{(userId) => (
				<LazyUserCardPopover
					userId={userId}
					data={data()}
					withMutualFriends={props.withMutualFriends ?? false}
					class={props.class}
				>
					{content()}
				</LazyUserCardPopover>
			)}
		</Show>
	);
}

// pages can render hundreds of closed cards, so the popover machinery mounts on the first press
function LazyUserCardPopover(props: {
	userId: number;
	/** Without it the card is fetched on the first press. */
	data: UserCardData | undefined;
	withMutualFriends: boolean;
	class: string | undefined;
	children: JSX.Element;
}) {
	const user = useUser();
	const [isActivated, setIsActivated] = createSignal(false);
	const [isOpen, setIsOpen] = createSignal(false);
	const fetcher = useFetcher<UserCardFriendshipLoaderData>();
	const cardFetcher = useCardFetcher(() => props.userId);
	const data = () => props.data ?? cardFetcher.data()?.card ?? undefined;

	const activate = () => {
		const wasActivated = isActivated();
		setIsActivated(true);
		setIsOpen(true);

		if (!data() && cardFetcher.state() === "idle") {
			void cardFetcher.load(userCardPage(props.userId));
		}

		// friendship is fetched by the first press only, a later one just retries a card that came back empty
		const viewer = user();
		if (!viewer || viewer.id === props.userId || wasActivated) return;

		void fetcher.load(
			userCardFriendshipSearchParams.href(
				userCardFriendshipPage(props.userId),
				{
					mutuals: props.withMutualFriends,
				},
			),
		);
	};

	// a card fetched here is not refreshed by the loaders' revalidation
	const refreshFetchedCard = () => {
		if (props.data) return;

		void cardFetcher.load(userCardPage(props.userId));
	};

	return (
		<Show
			when={isActivated() ? data() : undefined}
			fallback={
				<button
					type="button"
					class={[styles.trigger, props.class]}
					aria-haspopup="dialog"
					aria-busy={cardFetcher.state() === "loading" ? "true" : undefined}
					onClick={activate}
				>
					{props.children}
				</button>
			}
		>
			{(cardData) => (
				<UserCardPopover
					data={cardData()}
					friendship={fetcher.data()}
					withMutualFriends={props.withMutualFriends}
					isOpen={isOpen()}
					onOpenChange={setIsOpen}
					trigger={
						<CardTrigger class={props.class}>{props.children}</CardTrigger>
					}
					onNoteChange={refreshFetchedCard}
				/>
			)}
		</Show>
	);
}

/** The card's own trigger: replaces the pressed placeholder button, focused so closing the card returns focus here. */
function CardTrigger(props: {
	class: string | undefined;
	children: JSX.Element;
}) {
	let triggerButton: HTMLButtonElement | undefined;

	onSettled(() => {
		triggerButton?.focus();
	});

	return (
		<WithTriggerProps>
			{(trigger) => (
				<button
					type="button"
					class={[styles.trigger, props.class]}
					{...trigger}
					ref={(element) => {
						trigger.ref?.(element);
						triggerButton = element;
					}}
				>
					{props.children}
				</button>
			)}
		</WithTriggerProps>
	);
}

/**
 * The user's card opened from code and placed at the element `triggerRef` returns, for a press that
 * isn't the card's own trigger (a menu item). Mount it on the first open and keep it mounted: the
 * card (unless a route loader provides it) and the friendship are fetched on mount, and the dialogs
 * opened from the card outlive it closing.
 */
export function AnchoredUserCard(props: {
	userId: number;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	triggerRef: () => HTMLElement | null | undefined;
}) {
	const user = useUser();
	const lookedUpData = useUserCardData(() => props.userId);
	const cardFetcher = useCardFetcher(() => props.userId);
	const friendshipFetcher = useFetcher<UserCardFriendshipLoaderData>();
	const data = () => lookedUpData() ?? cardFetcher.data()?.card ?? undefined;

	onSettled(() => {
		if (!data() && cardFetcher.state() === "idle") {
			void cardFetcher.load(userCardPage(props.userId));
		}
		if (user()?.id !== props.userId) {
			void friendshipFetcher.load(
				userCardFriendshipSearchParams.href(
					userCardFriendshipPage(props.userId),
					{ mutuals: false },
				),
			);
		}
	});

	// a card fetched here is not refreshed by the loaders' revalidation
	const refreshFetchedCard = () => {
		if (lookedUpData()) return;

		void cardFetcher.load(userCardPage(props.userId));
	};

	return (
		<Show when={data()}>
			{(cardData) => (
				<UserCardPopover
					data={cardData()}
					friendship={friendshipFetcher.data()}
					withMutualFriends={false}
					isOpen={props.isOpen}
					onOpenChange={props.onOpenChange}
					triggerRef={props.triggerRef}
					onNoteChange={refreshFetchedCard}
				/>
			)}
		</Show>
	);
}

function UserCardPopover(props: {
	data: UserCardData;
	/** Lazy-loaded; `undefined` while the friendship fetch is in flight. */
	friendship: UserCardFriendship | undefined;
	withMutualFriends: boolean;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	/** The card's own trigger, when it has one. */
	trigger?: JSX.Element;
	/** Returns the element the card is placed at when opened from elsewhere, instead of `trigger`. */
	triggerRef?: () => HTMLElement | null | undefined;
	onNoteChange: () => void;
}) {
	const { t } = useTranslation(["common", "q"]);

	// on narrow viewports the card is placed vertically so it can shift to stay on-screen
	const layoutSize = useLayoutSize();
	const placement = () => (layoutSize() === "mobile" ? "bottom" : "right");

	const user = useUser();
	const isOwnCard = () => user()?.id === props.data.id;

	// outside the popover so the modals survive it closing when they take focus
	const [isNoteDialogOpen, setIsNoteDialogOpen] = createSignal(false);
	const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = createSignal(false);
	const [isReportDialogOpen, setIsReportDialogOpen] = createSignal(false);
	const deleteNoteFetcher = useFetcher();

	createEffect(
		() => deleteNoteFetcher.state(),
		(state, previousState) => {
			if (previousState === undefined || previousState === "idle") return;
			if (state !== "idle") return;

			revalidate();
			props.onNoteChange();
		},
	);

	// close the popover so only the modal is shown
	const openNoteDialog = () => {
		props.onOpenChange(false);
		setIsNoteDialogOpen(true);
	};

	const openDeleteConfirm = () => {
		props.onOpenChange(false);
		setIsDeleteConfirmOpen(true);
	};

	const openReportDialog = () => {
		props.onOpenChange(false);
		setIsReportDialogOpen(true);
	};

	const content = () => (
		<CardContent
			data={props.data}
			friendship={props.friendship}
			isOwnCard={isOwnCard()}
			withMutualFriends={props.withMutualFriends}
			onEditNote={openNoteDialog}
			onDeleteNote={openDeleteConfirm}
			onReport={user() ? openReportDialog : undefined}
		/>
	);

	return (
		<>
			{props.triggerRef ? (
				<SendouAnchoredPopover
					isOpen={props.isOpen}
					onOpenChange={(isOpen) => props.onOpenChange(isOpen)}
					triggerRef={props.triggerRef}
					placement={placement()}
					popoverClassName={styles.popover}
					aria-label={props.data.username}
				>
					{content()}
				</SendouAnchoredPopover>
			) : (
				<SendouPopover
					isOpen={props.isOpen}
					onOpenChange={(isOpen) => props.onOpenChange(isOpen)}
					placement={placement()}
					popoverClassName={styles.popover}
					trigger={props.trigger}
				>
					{content()}
				</SendouPopover>
			)}
			{isNoteDialogOpen() ? (
				<Loading>
					<AddPrivateNoteDialog
						userId={props.data.id}
						username={props.data.username}
						note={props.data.privateNote}
						onClose={() => {
							setIsNoteDialogOpen(false);
							props.onNoteChange();
						}}
					/>
				</Loading>
			) : null}
			{isReportDialogOpen() ? (
				<Loading>
					<ReportUserDialog
						userId={props.data.id}
						username={props.data.username}
						onClose={() => setIsReportDialogOpen(false)}
					/>
				</Loading>
			) : null}
			<FormWithConfirm
				isOpen={isDeleteConfirmOpen()}
				onOpenChange={setIsDeleteConfirmOpen}
				action={userCardNotePage(props.data.id)}
				fields={[["_action", "DELETE"]]}
				dialogHeading={t("q:privateNote.delete.header", {
					name: props.data.username,
				})}
				submitButtonText={t("common:actions.delete")}
				fetcher={deleteNoteFetcher}
			/>
		</>
	);
}

/**
 * Like {@link useUserCardData}, falling back to the card a `loadOnOpen` `UserCard` of the user
 * fetched, which is refreshed after a private note edit.
 */
export function useLoadedUserCardData(
	userId: Accessor<number | undefined>,
): Accessor<UserCardData | undefined> {
	const lookedUpData = useUserCardData(userId);
	const cardFetcher = useCardFetcher(userId);

	return () => lookedUpData() ?? cardFetcher.data()?.card ?? undefined;
}

// keyed so every trigger of one user (a chat avatar, name and pings) shares one fetch
function useCardFetcher(userId: Accessor<number | undefined>) {
	return useFetcher<UserCardLoaderData>({
		key: () => {
			const id = userId();
			return id === undefined ? undefined : `user-card-${id}`;
		},
	});
}

/** `UserCardData` from any matched route loader that spread `{ userCards }`, or `undefined`. */
export function useUserCardData(
	userId: Accessor<number | undefined>,
): Accessor<UserCardData | undefined> {
	const matches = useMatches();
	const contextCards = useContext(UserCardsContext);

	return () => {
		const id = userId();
		if (typeof id !== "number") return undefined;

		const contextCard = contextCards()?.[id];
		if (contextCard) return contextCard;

		for (const match of matches()) {
			const data = match.loaderData as
				| { userCards?: UserCardsById }
				| undefined;
			const card = data?.userCards?.[id];
			if (card) return card;
		}

		return undefined;
	};
}

function CardContent(props: {
	data: UserCardData;
	/** Lazy-loaded; `undefined` while the friendship fetch is in flight. */
	friendship: UserCardFriendship | undefined;
	isOwnCard: boolean;
	withMutualFriends: boolean;
	onEditNote: () => void;
	onDeleteNote: () => void;
	/** Not passed for logged-out viewers, hiding the report button. */
	onReport: (() => void) | undefined;
}) {
	const { t } = useTranslation(["common", "user"]);
	const location = useLocation();
	const user = useUser();
	const isLoggedIn = () => Boolean(user());

	const [isNoteOpen, setIsNoteOpen] = createSignal(false);

	const stats = () =>
		props.data.stats.toSorted(
			(a, b) => STAT_ORDER[a.type] - STAT_ORDER[b.type],
		);

	const romanizedUsername = useRomanizedName(() => props.data.username);

	const editPageUrl = () =>
		userCardEditPage({
			returnTo: `${location.pathname}${location.search}`,
		});

	// an existing note shows in-place (toggled); with no note the button opens the add modal directly
	const showNoteView = () => isNoteOpen() && props.data.privateNote !== null;
	const onNoteButtonPress = () => {
		if (props.data.privateNote === null) {
			props.onEditNote();
			return;
		}
		setIsNoteOpen((prev) => !prev);
	};
	const notePressShortcut = () =>
		props.isOwnCard || !isLoggedIn() ? undefined : onNoteButtonPress;

	return (
		<div
			class={styles.card}
			style={customThemeStyle(props.data.customTheme)}
			data-custom-theme={props.data.customTheme ? "true" : undefined}
		>
			<Banner banner={props.data.banner} />
			{props.data.freeAgentPostId !== null ? (
				<LinkButton
					to={`${lfgSearchParams.href(LFG_PAGE, { post: props.data.freeAgentPostId })}#${props.data.freeAgentPostId}`}
					size="miniscule"
					icon={<Megaphone />}
					class={styles.freeAgentBadge}
				>
					{t("user:card.freeAgent")}
				</LinkButton>
			) : null}
			<div class={styles.iconButtons}>
				{props.isOwnCard ? (
					<LinkButton to={editPageUrl()} size="miniscule" icon={<Pencil />}>
						{t("common:actions.edit")}
					</LinkButton>
				) : (
					<>
						{process.env.NODE_ENV === "development" ? (
							<ImpersonateButton userId={props.data.id} />
						) : null}
						{props.friendship &&
						!props.friendship.isFriend &&
						!props.data.isPlaceholder ? (
							<FriendRequestButton
								targetUserId={props.data.id}
								sentFriendRequest={props.friendship.sentFriendRequest}
								incomingFriendRequestId={
									props.friendship.incomingFriendRequestId
								}
							/>
						) : null}
						{isLoggedIn() ? (
							<SendouButton
								size="miniscule"
								shape="circle"
								icon={
									props.data.privateNote !== null ? (
										<NotebookText />
									) : (
										<NotebookPen />
									)
								}
								onClick={onNoteButtonPress}
								aria-label={t("user:card.editPrivateNote")}
							/>
						) : null}
						{props.onReport ? (
							<SendouButton
								size="miniscule"
								shape="circle"
								icon={<Flag />}
								onClick={() => props.onReport?.()}
								aria-label="Report user"
								data-testid="report-user-button"
							/>
						) : null}
					</>
				)}
			</div>
			<div class={styles.identity}>
				<Avatar
					user={props.data}
					size="md"
					class={styles.avatar}
					sentiment={props.data.privateNote?.sentiment}
					onPress={notePressShortcut()}
					withStatus
				/>
				<div class={styles.nameGroup}>
					<h2 class={[styles.username, "truncate"]}>
						{romanizedUsername() ?? props.data.username}
					</h2>
					{props.data.customUrl || props.data.pronouns ? (
						<div class={styles.subtitle}>
							{props.data.customUrl ? (
								<span class="truncate">{props.data.customUrl}</span>
							) : null}
							{props.data.customUrl && props.data.pronouns ? (
								<span>·</span>
							) : null}
							{props.data.pronouns ? (
								<span class={styles.pronouns}>
									{props.data.pronouns.subject}/{props.data.pronouns.object}
								</span>
							) : null}
						</div>
					) : null}
					{props.data.friendCode ? (
						<span class={styles.friendCode}>SW-{props.data.friendCode}</span>
					) : (
						/** reserve space */
						<span class={styles.friendCode}>{"​"}</span>
					)}
				</div>
			</div>
			{showNoteView() ? (
				<NoteView
					note={props.data.privateNote}
					onEdit={props.onEditNote}
					onDelete={props.onDeleteNote}
				/>
			) : (
				<>
					{stats().length > 0 ? (
						<div class={styles.stats}>
							<For each={stats()} keyed={(stat) => stat.type}>
								{(stat, i) => (
									<>
										{i() > 0 ? <span class={styles.statDivider} /> : null}
										<Stat stat={stat()} />
									</>
								)}
							</For>
						</div>
					) : null}
					{props.isOwnCard ||
					!props.withMutualFriends ||
					!isLoggedIn() ? null : (
						<CardMutualFriends friendship={props.friendship} />
					)}
					{props.data.shortBio ? (
						<p class={styles.bio}>{props.data.shortBio}</p>
					) : null}
					<div class={styles.links}>
						<LinkButton
							to={userPage(props.data)}
							variant="outlined"
							size="small"
						>
							{t("user:card.viewUserPage")}
						</LinkButton>
						{props.data.stream ? (
							<LinkButton
								to={props.data.stream.url}
								isExternal
								variant="outlined"
								size="small"
								icon={
									<StreamPlatformIcon platform={props.data.stream.platform} />
								}
							>
								{t("user:card.watchStream")}
							</LinkButton>
						) : null}
					</div>
				</>
			)}
		</div>
	);
}

function NoteView(props: {
	note: UserCardData["privateNote"];
	onEdit: () => void;
	onDelete: () => void;
}) {
	const { t } = useTranslation(["common", "user"]);

	return (
		<div class={styles.noteView}>
			<div class={styles.noteHeaderGroup}>
				<span class={styles.noteHeader}>{t("user:card.privateNote")}</span>
				{props.note ? (
					<LocaleTime
						date={props.note.updatedAt}
						options={{ day: "numeric", month: "numeric", year: "numeric" }}
						class={styles.noteDate}
						inline
					/>
				) : null}
			</div>
			{props.note?.text ? (
				<p class={styles.noteText}>{props.note.text}</p>
			) : null}
			<div class={styles.noteViewActions}>
				<SendouButton
					variant="minimal"
					size="miniscule"
					icon={<Pencil />}
					onClick={() => props.onEdit()}
				>
					{t("common:actions.edit")}
				</SendouButton>
				<SendouButton
					variant="minimal-destructive"
					size="miniscule"
					icon={<Trash2 />}
					onClick={() => props.onDelete()}
				>
					{t("common:actions.delete")}
				</SendouButton>
			</div>
		</div>
	);
}

/** Sends a friend request, or accepts one the shown user already sent; cancelling happens on `/friends`. */
function FriendRequestButton(props: {
	targetUserId: number;
	sentFriendRequest: boolean;
	incomingFriendRequestId: number | null;
}) {
	const { t } = useTranslation(["user"]);
	const fetcher = useFetcher();
	const acceptRequest = useActionSubmit(acceptFriendRequestSchema, {
		action: FRIENDS_PAGE,
		fetcher,
	});
	const sendRequest = useActionSubmit(sendFriendRequestBaseSchema, {
		action: FRIENDS_PAGE,
		fetcher,
	});
	const acceptsIncomingRequest = () => props.incomingFriendRequestId !== null;

	// the send toast waits for the round-trip (the action can still reject on the pending limit); the
	// accept path unmounts this button on revalidation, so its toast fires from the press handler
	createEffect(
		() => ({
			state: fetcher.state(),
			data: fetcher.data(),
			acceptsIncomingRequest: acceptsIncomingRequest(),
		}),
		(current, previous) => {
			if (
				!current.acceptsIncomingRequest &&
				previous?.state === "submitting" &&
				current.state !== "submitting" &&
				current.data === null
			) {
				toastQueue.add(
					{ message: t("user:card.friendRequestSent"), variant: "success" },
					{ timeout: 5000 },
				);
			}
		},
	);

	const requestPending = () =>
		props.sentFriendRequest ||
		fetcher.state() !== "idle" ||
		fetcher.data() === null;

	return (
		<Switch
			fallback={
				<SendouButton
					size="miniscule"
					shape="circle"
					icon={<UserPlus />}
					aria-label={t("user:card.sendFriendRequest")}
					onClick={() =>
						sendRequest.submit("SEND_REQUEST", { userId: props.targetUserId })
					}
				/>
			}
		>
			<Match when={acceptsIncomingRequest()}>
				<SendouButton
					size="miniscule"
					shape="circle"
					icon={<UserPlus />}
					isDisabled={fetcher.state() !== "idle" || fetcher.data() === null}
					aria-label="Accept friend request"
					onClick={() => {
						const friendRequestId = props.incomingFriendRequestId;
						if (friendRequestId === null) return;
						toastQueue.add(
							{
								message: t("user:card.friendRequestAccepted"),
								variant: "success",
							},
							{ timeout: 5000 },
						);
						acceptRequest.submit("ACCEPT_REQUEST", { friendRequestId });
					}}
				/>
			</Match>
			<Match when={requestPending()}>
				<SendouButton
					size="miniscule"
					shape="circle"
					icon={<UserRoundCheck />}
					isDisabled
					aria-label={t("user:card.friendRequestPending")}
				/>
			</Match>
		</Switch>
	);
}

function ImpersonateButton(props: { userId: number }) {
	const location = useLocation();

	return (
		<form method="post" action={impersonateUrl(props.userId)}>
			<input
				type="hidden"
				name="returnTo"
				value={`${location.pathname}${location.search}`}
			/>
			<SendouButton
				type="submit"
				size="miniscule"
				shape="circle"
				icon={<VenetianMask />}
				aria-label="Impersonate user"
			/>
		</form>
	);
}

/** Has reserved height so the card does not shift when the lazy friendship fetch resolves. */
function CardMutualFriends(props: {
	friendship: UserCardFriendship | undefined;
}) {
	const { t } = useTranslation(["user"]);

	return (
		<div class={styles.mutualFriends}>
			{props.friendship === undefined ? null : props.friendship.mutualFriends
					.length === 0 ? (
				<span class={styles.noMutualFriends}>
					{t("user:card.noMutualFriends")}
				</span>
			) : (
				<MutualFriends
					mutualFriends={props.friendship.mutualFriends}
					withoutPopover
				/>
			)}
		</div>
	);
}

function Banner(props: { banner: UserCardData["banner"] }) {
	const style = (): JSX.CSSProperties => {
		const banner = props.banner;
		switch (banner.type) {
			case "STAGE":
				return {
					"background-image": `url(${stageBannerImageUrl(banner.stageId)})`,
				};
			case "URL":
				return { "background-image": `url(${banner.url})` };
			case "COLOR":
				return { "background-color": banner.hexCode };
			default:
				assertUnreachable(banner);
		}
	};

	return (
		<div class={styles.banner} style={style()} data-testid="user-card-banner" />
	);
}

function Stat(props: { stat: UserCardData["stats"][number] }) {
	const { t } = useTranslation(["user"]);

	const xpStat = () => (props.stat.type === "XP" ? props.stat : null);
	const divStat = () => (props.stat.type === "DIV" ? props.stat : null);
	const plusStat = () => (props.stat.type === "PLUS" ? props.stat : null);
	const seasonStat = () => (props.stat.type === "SEASON" ? props.stat : null);

	return (
		<Switch>
			<Match when={xpStat()}>
				{(stat) => {
					const unverified = () =>
						stat().values.find((value) => !value.isVerified);
					const verified = () =>
						stat().values.find((value) => value.isVerified);
					const primary = () => unverified() ?? verified();
					const secondary = () => (unverified() ? verified() : undefined);

					return (
						<span class={[styles.stat, styles.xpStat]}>
							<Show when={primary()}>
								{(primaryValue) => (
									<span class={styles.xpPrimary}>
										<span class={styles.xpPrimaryIcons}>
											{primaryValue().isVerified ? (
												<BadgeCheck
													class={
														primaryValue().region === "WEST"
															? styles.xpVerifiedIconSmall
															: styles.xpVerifiedIconLarge
													}
												/>
											) : null}
											<DivImage region={primaryValue().region} />
										</span>
										{primaryValue().points}
										{t("user:card.xp")}
									</span>
								)}
							</Show>
							<Show when={secondary()}>
								{(secondaryValue) => (
									<span class={styles.xpVerified}>
										<BadgeCheck class={styles.xpVerifiedIconSmall} />
										<DivImage region={secondaryValue().region} />
										{secondaryValue().points}
										{t("user:card.xp")}
									</span>
								)}
							</Show>
						</span>
					);
				}}
			</Match>
			<Match when={divStat()}>
				{(stat) => <span class={styles.stat}>Div {stat().value}</span>}
			</Match>
			<Match when={plusStat()}>
				{(stat) => (
					<span class={[styles.stat, styles.plusStat]}>
						<Image path={navIconUrl("plus")} alt="+" size={24} />
						{stat().value}
					</span>
				)}
			</Match>
			<Match when={seasonStat()}>
				{(stat) => (
					<span class={styles.seasonStat}>
						<TierImage tier={stat().value} width={32} />
						{typeof stat().top === "number" ? (
							<span class={styles.seasonTop}>
								<Placement
									placement={stat().top as number}
									size={14}
									showAsSuperscript={false}
									textOnly
								/>
							</span>
						) : null}
					</span>
				)}
			</Match>
		</Switch>
	);
}

function DivImage(props: { region: XRankPlacementRegion }) {
	const { t } = useTranslation(["common"]);

	return (
		<>
			{props.region !== "WEST" ? null : (
				<Image
					path={brandImageUrl(TENTATEK_BRAND_ID)}
					alt={t("common:divisions.WEST")}
					width={18}
					height={18}
				/>
			)}
		</>
	);
}

function customThemeStyle(
	customTheme: UserCardData["customTheme"],
): JSX.CSSProperties {
	if (!customTheme) return {};

	return R.pickBy(
		customTheme,
		(value, key) =>
			value !== null && !key.includes("--_size") && !key.includes("--_border"),
	) as JSX.CSSProperties;
}
