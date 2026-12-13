import clsx from "clsx";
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
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Form, useFetcher, useLocation, useMatches } from "react-router";
import * as R from "remeda";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import {
	SendouAnchoredPopover,
	SendouPopover,
} from "~/components/elements/Popover";
import { toastQueue } from "~/components/elements/Toast";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Image, TierImage } from "~/components/Image";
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
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useLayoutSize } from "~/hooks/useLayoutSize";
import { useRomanizedName } from "~/hooks/useRomanizedName";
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
const AddPrivateNoteDialog = React.lazy(() =>
	import("./AddPrivateNoteDialog").then((module) => ({
		default: module.AddPrivateNoteDialog,
	})),
);
const ReportUserDialog = React.lazy(() =>
	import("~/features/user-report/components/ReportUserDialog").then(
		(module) => ({ default: module.ReportUserDialog }),
	),
);

const TENTATEK_BRAND_ID: BrandId = "B10";

const STAT_ORDER: Record<UserCardStat["type"], number> = {
	XP: 0,
	SEASON: 1,
	PLUS: 2,
	DIV: 3,
};

/**
 * Popover trigger showing the user's card. Data is resolved from the route tree by `userId` (a
 * parent loader spread `{ userCards }`) or passed as `data`; without data `children` render plain,
 * unless `loadOnOpen` fetches it from `/user-card/:id` on the first press.
 * Friendship data is lazy-loaded from `/user-card/:id/friendship` on first open by a logged-in viewer.
 */
export function UserCard({
	userId,
	data: dataProp,
	withMutualFriends = false,
	loadOnOpen = false,
	className,
	children,
}: {
	userId?: number;
	data?: UserCardData;
	/** Fetch and show the mutual friends row. Off by default. */
	withMutualFriends?: boolean;
	/** Fetch the card on the first press when no loader provides it, for data from API routes (the chat). */
	loadOnOpen?: boolean;
	/** Class of the trigger button. */
	className?: string;
	children: React.ReactNode;
}) {
	const lookedUpData = useUserCardData(userId);
	const data = dataProp ?? lookedUpData;
	const cardUserId = data?.id ?? (loadOnOpen ? userId : undefined);

	if (cardUserId === undefined) return <>{children}</>;

	// keyed so friendship state doesn't carry over to another user e.g. when navigating between user pages
	return (
		<LazyUserCardPopover
			key={cardUserId}
			userId={cardUserId}
			data={data}
			withMutualFriends={withMutualFriends}
			className={className}
		>
			{children}
		</LazyUserCardPopover>
	);
}

// pages can render hundreds of closed cards, so the popover machinery mounts on the first press
function LazyUserCardPopover({
	userId,
	data: dataProp,
	withMutualFriends,
	className,
	children,
}: {
	userId: number;
	/** Without it the card is fetched on the first press. */
	data: UserCardData | undefined;
	withMutualFriends: boolean;
	className: string | undefined;
	children: React.ReactNode;
}) {
	const user = useUser();
	const [isActivated, setIsActivated] = React.useState(false);
	const [isOpen, setIsOpen] = React.useState(false);
	const fetcher = useFetcher<UserCardFriendshipLoaderData>();
	const cardFetcher = useCardFetcher(userId);
	const data = dataProp ?? cardFetcher.data?.card ?? undefined;

	const activate = () => {
		setIsActivated(true);
		setIsOpen(true);

		if (!data && cardFetcher.state === "idle") {
			cardFetcher.load(userCardPage(userId));
		}

		// friendship is fetched by the first press only, a later one just retries a card that came back empty
		if (!user || user.id === userId || isActivated) return;

		fetcher.load(
			userCardFriendshipSearchParams.href(userCardFriendshipPage(userId), {
				mutuals: withMutualFriends,
			}),
		);
	};

	if (!isActivated || !data) {
		return (
			<button
				type="button"
				className={clsx(styles.trigger, className)}
				aria-haspopup="dialog"
				aria-busy={cardFetcher.state === "loading" ? true : undefined}
				onClick={activate}
			>
				{children}
			</button>
		);
	}

	const triggerClassName = clsx(styles.trigger, className);
	const trigger = (
		// replaces the pressed placeholder button, focused so closing the card returns focus here
		// biome-ignore lint/a11y/noAutofocus: see above
		<button type="button" className={triggerClassName} autoFocus>
			{children}
		</button>
	);

	return (
		<UserCardPopover
			data={data}
			friendship={fetcher.data}
			withMutualFriends={withMutualFriends}
			isOpen={isOpen}
			onOpenChange={setIsOpen}
			anchor={{ trigger }}
		/>
	);
}

/**
 * The user's card opened from code and placed at `triggerRef`, for a press that isn't the card's
 * own trigger (a menu item). Mount it on the first open and keep it mounted: the card (unless a
 * route loader provides it) and the friendship are fetched on mount, and the dialogs opened from
 * the card outlive it closing.
 */
export function AnchoredUserCard({
	userId,
	isOpen,
	onOpenChange,
	triggerRef,
}: {
	userId: number;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	triggerRef: React.RefObject<HTMLElement | null>;
}) {
	const user = useUser();
	const lookedUpData = useUserCardData(userId);
	const cardFetcher = useCardFetcher(userId);
	const friendshipFetcher = useFetcher<UserCardFriendshipLoaderData>();
	const data = lookedUpData ?? cardFetcher.data?.card ?? undefined;

	const needsCardFetch = !data && cardFetcher.state === "idle";
	const needsFriendshipFetch = user?.id !== userId;
	const fetchedRef = React.useRef(false);
	React.useEffect(() => {
		if (fetchedRef.current) return;
		fetchedRef.current = true;

		if (needsCardFetch) cardFetcher.load(userCardPage(userId));
		if (needsFriendshipFetch) {
			friendshipFetcher.load(
				userCardFriendshipSearchParams.href(userCardFriendshipPage(userId), {
					mutuals: false,
				}),
			);
		}
	}, [
		needsCardFetch,
		needsFriendshipFetch,
		cardFetcher.load,
		friendshipFetcher.load,
		userId,
	]);

	if (!data) return null;

	return (
		<UserCardPopover
			data={data}
			friendship={friendshipFetcher.data}
			withMutualFriends={false}
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			anchor={{ triggerRef }}
		/>
	);
}

function UserCardPopover({
	data,
	friendship,
	withMutualFriends,
	isOpen,
	onOpenChange,
	anchor,
}: {
	data: UserCardData;
	/** Lazy-loaded; `undefined` while the friendship fetch is in flight. */
	friendship: UserCardFriendship | undefined;
	withMutualFriends: boolean;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	/** The card's own trigger, or the element it is placed at when opened from elsewhere. */
	anchor:
		| { trigger: React.ReactElement<Record<string, unknown>> }
		| { triggerRef: React.RefObject<HTMLElement | null> };
}) {
	const { t } = useTranslation(["common", "q"]);

	// on narrow viewports the card is placed vertically so React Aria can shift it to stay on-screen
	const placement = useLayoutSize() === "mobile" ? "bottom" : "right";

	const user = useUser();
	const isOwnCard = user?.id === data.id;

	// outside the popover so the modals survive it closing when they take focus
	const [isNoteDialogOpen, setIsNoteDialogOpen] = React.useState(false);
	const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = React.useState(false);
	const [isReportDialogOpen, setIsReportDialogOpen] = React.useState(false);

	// close the popover so only the modal is shown
	const openNoteDialog = () => {
		onOpenChange(false);
		setIsNoteDialogOpen(true);
	};

	const openDeleteConfirm = () => {
		onOpenChange(false);
		setIsDeleteConfirmOpen(true);
	};

	const openReportDialog = () => {
		onOpenChange(false);
		setIsReportDialogOpen(true);
	};

	const content = (
		<CardContent
			data={data}
			friendship={friendship}
			isOwnCard={isOwnCard}
			withMutualFriends={withMutualFriends}
			onEditNote={openNoteDialog}
			onDeleteNote={openDeleteConfirm}
			onReport={user ? openReportDialog : undefined}
		/>
	);

	return (
		<>
			{"triggerRef" in anchor ? (
				<SendouAnchoredPopover
					isOpen={isOpen}
					onOpenChange={onOpenChange}
					triggerRef={anchor.triggerRef}
					placement={placement}
					popoverClassName={styles.popover}
					aria-label={data.username}
				>
					{content}
				</SendouAnchoredPopover>
			) : (
				<SendouPopover
					isOpen={isOpen}
					onOpenChange={onOpenChange}
					placement={placement}
					popoverClassName={styles.popover}
					trigger={anchor.trigger}
				>
					{content}
				</SendouPopover>
			)}
			{isNoteDialogOpen ? (
				<React.Suspense>
					<AddPrivateNoteDialog
						userId={data.id}
						username={data.username}
						note={data.privateNote}
						onClose={() => setIsNoteDialogOpen(false)}
					/>
				</React.Suspense>
			) : null}
			{isReportDialogOpen ? (
				<React.Suspense>
					<ReportUserDialog
						userId={data.id}
						username={data.username}
						onClose={() => setIsReportDialogOpen(false)}
					/>
				</React.Suspense>
			) : null}
			<FormWithConfirm
				isOpen={isDeleteConfirmOpen}
				onOpenChange={setIsDeleteConfirmOpen}
				action={userCardNotePage(data.id)}
				fields={[["_action", "DELETE"]]}
				dialogHeading={t("q:privateNote.delete.header", {
					name: data.username,
				})}
				submitButtonText={t("common:actions.delete")}
			/>
		</>
	);
}

/**
 * Like {@link useUserCardData}, falling back to the card a `loadOnOpen` `UserCard` of the user
 * fetched, which is revalidated after actions (a private note edit) like a loader.
 */
export function useLoadedUserCardData(
	userId: number | undefined,
): UserCardData | undefined {
	const lookedUpData = useUserCardData(userId);
	const cardFetcher = useCardFetcher(userId);

	return lookedUpData ?? cardFetcher.data?.card ?? undefined;
}

// keyed so every trigger of one user (a chat avatar, name and pings) shares one fetch
function useCardFetcher(userId: number | undefined) {
	return useFetcher<UserCardLoaderData>({
		key: userId === undefined ? undefined : `user-card-${userId}`,
	});
}

/** `UserCardData` from any matched route loader that spread `{ userCards }`, or `undefined`. */
export function useUserCardData(
	userId: number | undefined,
): UserCardData | undefined {
	const matches = useMatches();

	if (typeof userId !== "number") return undefined;

	for (const match of matches) {
		const data = match.loaderData as { userCards?: UserCardsById } | undefined;
		const card = data?.userCards?.[userId];
		if (card) return card;
	}

	return undefined;
}

function CardContent({
	data,
	friendship,
	isOwnCard,
	withMutualFriends,
	onEditNote,
	onDeleteNote,
	onReport,
}: {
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
	const isLoggedIn = Boolean(useUser());

	const [isNoteOpen, setIsNoteOpen] = React.useState(false);

	const stats = data.stats.toSorted(
		(a, b) => STAT_ORDER[a.type] - STAT_ORDER[b.type],
	);

	const romanizedUsername = useRomanizedName(data.username);

	const editPageUrl = userCardEditPage({
		returnTo: `${location.pathname}${location.search}`,
	});

	// an existing note shows in-place (toggled); with no note the button opens the add modal directly
	const showNoteView = isNoteOpen && data.privateNote !== null;
	const onNoteButtonPress = () => {
		if (data.privateNote === null) {
			onEditNote();
			return;
		}
		setIsNoteOpen((prev) => !prev);
	};

	return (
		<div
			className={styles.card}
			style={customThemeStyle(data.customTheme)}
			data-custom-theme={data.customTheme ? true : undefined}
		>
			<Banner banner={data.banner} />
			{data.freeAgentPostId !== null ? (
				<LinkButton
					to={`${lfgSearchParams.href(LFG_PAGE, { post: data.freeAgentPostId })}#${data.freeAgentPostId}`}
					size="miniscule"
					icon={<Megaphone />}
					className={styles.freeAgentBadge}
				>
					{t("user:card.freeAgent")}
				</LinkButton>
			) : null}
			<div className={styles.iconButtons}>
				{isOwnCard ? (
					<LinkButton to={editPageUrl} size="miniscule" icon={<Pencil />}>
						{t("common:actions.edit")}
					</LinkButton>
				) : (
					<>
						{process.env.NODE_ENV === "development" ? (
							<ImpersonateButton userId={data.id} />
						) : null}
						{friendship && !friendship.isFriend && !data.isPlaceholder ? (
							<FriendRequestButton
								targetUserId={data.id}
								sentFriendRequest={friendship.sentFriendRequest}
								incomingFriendRequestId={friendship.incomingFriendRequestId}
							/>
						) : null}
						{isLoggedIn ? (
							<SendouButton
								size="miniscule"
								shape="circle"
								icon={
									data.privateNote !== null ? <NotebookText /> : <NotebookPen />
								}
								onClick={onNoteButtonPress}
								aria-label={t("user:card.editPrivateNote")}
							/>
						) : null}
						{onReport ? (
							<SendouButton
								size="miniscule"
								shape="circle"
								icon={<Flag />}
								onClick={onReport}
								aria-label="Report user"
								data-testid="report-user-button"
							/>
						) : null}
					</>
				)}
			</div>
			<div className={styles.identity}>
				<Avatar
					user={data}
					size="md"
					className={styles.avatar}
					sentiment={data.privateNote?.sentiment}
					onPress={isOwnCard || !isLoggedIn ? undefined : onNoteButtonPress}
					withStatus
				/>
				<div className={styles.nameGroup}>
					<h2 className={clsx(styles.username, "truncate")}>
						{romanizedUsername ?? data.username}
					</h2>
					{data.customUrl || data.pronouns ? (
						<div className={styles.subtitle}>
							{data.customUrl ? (
								<span className="truncate">{data.customUrl}</span>
							) : null}
							{data.customUrl && data.pronouns ? <span>·</span> : null}
							{data.pronouns ? (
								<span className={styles.pronouns}>
									{data.pronouns.subject}/{data.pronouns.object}
								</span>
							) : null}
						</div>
					) : null}
					{data.friendCode ? (
						<span className={styles.friendCode}>SW-{data.friendCode}</span>
					) : (
						/** reserve space */
						<span className={styles.friendCode}>{"\u200b"}</span>
					)}
				</div>
			</div>
			{showNoteView ? (
				<NoteView
					note={data.privateNote}
					onEdit={onEditNote}
					onDelete={onDeleteNote}
				/>
			) : (
				<>
					{stats.length > 0 ? (
						<div className={styles.stats}>
							{stats.map((stat, i) => (
								<React.Fragment key={stat.type}>
									{i > 0 ? <span className={styles.statDivider} /> : null}
									<Stat stat={stat} />
								</React.Fragment>
							))}
						</div>
					) : null}
					{isOwnCard || !withMutualFriends || !isLoggedIn ? null : (
						<CardMutualFriends friendship={friendship} />
					)}
					{data.shortBio ? <p className={styles.bio}>{data.shortBio}</p> : null}
					<div className={styles.links}>
						<LinkButton to={userPage(data)} variant="outlined" size="small">
							{t("user:card.viewUserPage")}
						</LinkButton>
						{data.stream ? (
							<LinkButton
								to={data.stream.url}
								isExternal
								variant="outlined"
								size="small"
								icon={<StreamPlatformIcon platform={data.stream.platform} />}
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

function NoteView({
	note,
	onEdit,
	onDelete,
}: {
	note: UserCardData["privateNote"];
	onEdit: () => void;
	onDelete: () => void;
}) {
	const { t } = useTranslation(["common", "user"]);

	return (
		<div className={styles.noteView}>
			<div className={styles.noteHeaderGroup}>
				<span className={styles.noteHeader}>{t("user:card.privateNote")}</span>
				{note ? (
					<LocaleTime
						date={note.updatedAt}
						options={{ day: "numeric", month: "numeric", year: "numeric" }}
						className={styles.noteDate}
						inline
					/>
				) : null}
			</div>
			{note?.text ? <p className={styles.noteText}>{note.text}</p> : null}
			<div className={styles.noteViewActions}>
				<SendouButton
					variant="minimal"
					size="miniscule"
					icon={<Pencil />}
					onClick={onEdit}
				>
					{t("common:actions.edit")}
				</SendouButton>
				<SendouButton
					variant="minimal-destructive"
					size="miniscule"
					icon={<Trash2 />}
					onClick={onDelete}
				>
					{t("common:actions.delete")}
				</SendouButton>
			</div>
		</div>
	);
}

/** Sends a friend request, or accepts one the shown user already sent; cancelling happens on `/friends`. */
function FriendRequestButton({
	targetUserId,
	sentFriendRequest,
	incomingFriendRequestId,
}: {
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
	const previousStateRef = React.useRef(fetcher.state);
	const acceptsIncomingRequest = incomingFriendRequestId !== null;

	// the send toast waits for the round-trip (the action can still reject on the pending limit); the
	// accept path unmounts this button on revalidation, so its toast fires from the press handler
	React.useEffect(() => {
		if (
			!acceptsIncomingRequest &&
			previousStateRef.current === "submitting" &&
			fetcher.state !== "submitting" &&
			fetcher.data === null
		) {
			toastQueue.add(
				{ message: t("user:card.friendRequestSent"), variant: "success" },
				{ timeout: 5000 },
			);
		}
		previousStateRef.current = fetcher.state;
	}, [fetcher.state, fetcher.data, acceptsIncomingRequest, t]);

	if (acceptsIncomingRequest) {
		return (
			<SendouButton
				size="miniscule"
				shape="circle"
				icon={<UserPlus />}
				isDisabled={fetcher.state !== "idle" || fetcher.data === null}
				aria-label="Accept friend request"
				onClick={() => {
					if (incomingFriendRequestId === null) return;
					toastQueue.add(
						{
							message: t("user:card.friendRequestAccepted"),
							variant: "success",
						},
						{ timeout: 5000 },
					);
					acceptRequest.submit("ACCEPT_REQUEST", {
						friendRequestId: incomingFriendRequestId,
					});
				}}
			/>
		);
	}

	const requestPending =
		sentFriendRequest || fetcher.state !== "idle" || fetcher.data === null;

	if (requestPending) {
		return (
			<SendouButton
				size="miniscule"
				shape="circle"
				icon={<UserRoundCheck />}
				isDisabled
				aria-label={t("user:card.friendRequestPending")}
			/>
		);
	}

	return (
		<SendouButton
			size="miniscule"
			shape="circle"
			icon={<UserPlus />}
			aria-label={t("user:card.sendFriendRequest")}
			onClick={() =>
				sendRequest.submit("SEND_REQUEST", { userId: targetUserId })
			}
		/>
	);
}

function ImpersonateButton({ userId }: { userId: number }) {
	const location = useLocation();

	return (
		<Form method="post" action={impersonateUrl(userId)} reloadDocument>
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
		</Form>
	);
}

/** Has reserved height so the card does not shift when the lazy friendship fetch resolves. */
function CardMutualFriends({
	friendship,
}: {
	friendship: UserCardFriendship | undefined;
}) {
	const { t } = useTranslation(["user"]);

	return (
		<div className={styles.mutualFriends}>
			{friendship === undefined ? null : friendship.mutualFriends.length ===
				0 ? (
				<span className={styles.noMutualFriends}>
					{t("user:card.noMutualFriends")}
				</span>
			) : (
				<MutualFriends
					mutualFriends={friendship.mutualFriends}
					withoutPopover
				/>
			)}
		</div>
	);
}

function Banner({ banner }: { banner: UserCardData["banner"] }) {
	const style = (() => {
		switch (banner.type) {
			case "STAGE":
				return {
					backgroundImage: `url(${stageBannerImageUrl(banner.stageId)})`,
				};
			case "URL":
				return { backgroundImage: `url(${banner.url})` };
			case "COLOR":
				return { backgroundColor: banner.hexCode };
			default:
				assertUnreachable(banner);
		}
	})();

	return (
		<div
			className={styles.banner}
			style={style}
			data-testid="user-card-banner"
		/>
	);
}

function Stat({ stat }: { stat: UserCardData["stats"][number] }) {
	const { t } = useTranslation(["user"]);

	switch (stat.type) {
		case "XP": {
			const unverified = stat.values.find((value) => !value.isVerified);
			const verified = stat.values.find((value) => value.isVerified);
			const primary = unverified ?? verified;
			const secondary = unverified ? verified : undefined;

			return (
				<span className={clsx(styles.stat, styles.xpStat)}>
					{primary ? (
						<span className={styles.xpPrimary}>
							<span className={styles.xpPrimaryIcons}>
								{primary.isVerified ? (
									<BadgeCheck
										className={
											primary.region === "WEST"
												? styles.xpVerifiedIconSmall
												: styles.xpVerifiedIconLarge
										}
									/>
								) : null}
								<DivImage region={primary.region} />
							</span>
							{primary.points}
							{t("user:card.xp")}
						</span>
					) : null}
					{secondary ? (
						<span className={styles.xpVerified}>
							<BadgeCheck className={styles.xpVerifiedIconSmall} />
							<DivImage region={secondary.region} />
							{secondary.points}
							{t("user:card.xp")}
						</span>
					) : null}
				</span>
			);
		}
		case "DIV":
			return <span className={styles.stat}>Div {stat.value}</span>;
		case "PLUS":
			return (
				<span className={clsx(styles.stat, styles.plusStat)}>
					<Image path={navIconUrl("plus")} alt="+" size={24} />
					{stat.value}
				</span>
			);
		case "SEASON":
			return (
				<span className={styles.seasonStat}>
					<TierImage tier={stat.value} width={32} />
					{typeof stat.top === "number" ? (
						<span className={styles.seasonTop}>
							<Placement
								placement={stat.top}
								size={14}
								showAsSuperscript={false}
								textOnly
							/>
						</span>
					) : null}
				</span>
			);
		default:
			assertUnreachable(stat);
	}
}

function DivImage({ region }: { region: XRankPlacementRegion }) {
	const { t } = useTranslation(["common"]);

	if (region !== "WEST") return null;

	return (
		<Image
			path={brandImageUrl(TENTATEK_BRAND_ID)}
			alt={t("common:divisions.WEST")}
			width={18}
			height={18}
		/>
	);
}

function customThemeStyle(
	customTheme: UserCardData["customTheme"],
): React.CSSProperties {
	if (!customTheme) return {};

	return R.pickBy(
		customTheme,
		(value, key) =>
			value !== null && !key.includes("--_size") && !key.includes("--_border"),
	) as React.CSSProperties;
}
