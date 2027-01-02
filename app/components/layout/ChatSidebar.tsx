import clsx from "clsx";
import type { TFunction } from "i18next";
import {
	createEffect,
	createMemo,
	createSignal,
	Errored,
	For,
	Loading,
	lazy,
	Match,
	onSettled,
	Show,
	Switch,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouTab,
	SendouTabList,
	SendouTabs,
} from "~/components/elements/Tabs";
import {
	ArrowLeft,
	ChevronDown,
	ChevronRight,
	MessageSquare,
	X,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import {
	useChatContext,
	useCurrentRouteChatRooms,
} from "~/features/chat/ChatProvider";
import { messageMaxLength } from "~/features/chat/chat-constants";
import type { ChatRoomListItem } from "~/features/chat/chat-types";
import * as LogLayout from "~/features/chat/core/LogLayout";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { APP_ICON_URL, navIconUrl } from "~/utils/urls";
import {
	ListItemButton,
	ListItemImage,
	ListItemSubtitle,
	ListItemTexts,
	ListItemTitle,
} from "../ListItem";
import { NavIconContainer } from "../SideNav";
import styles from "./ChatSidebar.module.css";

const Chat = lazy(() => import("~/features/chat/components/Chat"), {
	export: "Chat",
});

export function ChatSidebar(props: { onClose?: () => void }) {
	const chatContext = useChatContext();
	const [showInactive, setShowInactive] = createSignal(false);

	// while the room list is looked at
	onSettled(() => void Chat.preload());

	return (
		<Show when={chatContext}>
			{(context) => (
				<Switch
					fallback={
						<RoomList
							onClose={props.onClose}
							showInactive={showInactive()}
							setShowInactive={setShowInactive}
						/>
					}
				>
					<Match when={context().activeRoomIds().length > 0}>
						<ChatView onClose={props.onClose} />
					</Match>
					<Match when={!context().roomsLoaded()}>
						<LoadingState onClose={props.onClose} />
					</Match>
				</Switch>
			)}
		</Show>
	);
}

interface RoomDisplay {
	title: string;
	subtitle: string;
	imageUrl: string;
}

function useRoomDisplay() {
	const { t } = useTranslation(["common"]);
	const { formatter: dateFormatter } = useDateTimeFormat({
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
	});

	return (room: ChatRoomListItem): RoomDisplay => {
		switch (room.type) {
			case "SQ_GROUP": {
				return {
					title: t("common:chat.room.group", {
						members: room.participantUserIds.length,
					}),
					subtitle: "SendouQ",
					imageUrl: `${navIconUrl("sendouq")}.avif`,
				};
			}
			case "SQ_MATCH": {
				return {
					title: t("common:chat.room.match", { id: room.titleParams.matchId }),
					subtitle: "SendouQ",
					imageUrl: `${navIconUrl("sendouq")}.avif`,
				};
			}
			case "TOURNAMENT_MATCH": {
				return {
					title: t("common:chat.room.match", { id: room.titleParams.matchId }),
					subtitle: room.titleParams.tournamentName,
					imageUrl: room.imageUrl ?? `${navIconUrl("medal")}.avif`,
				};
			}
			case "TOURNAMENT_TEAM": {
				return {
					title: room.titleParams.teamName,
					subtitle: room.titleParams.tournamentName,
					imageUrl: room.imageUrl ?? `${navIconUrl("medal")}.avif`,
				};
			}
			case "TOURNAMENT_BROADCAST": {
				return {
					title: t("common:chat.room.broadcast", {
						channel: room.titleParams.channelName,
					}),
					subtitle: room.titleParams.tournamentName,
					imageUrl: room.imageUrl ?? `${navIconUrl("medal")}.avif`,
				};
			}
			case "SCRIM": {
				return {
					title: dateFormatter().format(
						Temporal.Instant.fromEpochMilliseconds(
							Number(room.titleParams.startsAt) * 1000,
						),
					),
					subtitle: t("common:chat.room.scrim"),
					imageUrl: `${navIconUrl("scrims")}.avif`,
				};
			}
			case "LOBBY": {
				return {
					title: room.titleParams.name,
					subtitle: t("common:chat.room.lobby"),
					imageUrl: `${navIconUrl("lobbies")}.avif`,
				};
			}
			case "LOBBY_TEAM": {
				return {
					title:
						room.titleParams.side === "ALPHA"
							? t("common:chat.room.lobbyTeamAlpha")
							: t("common:chat.room.lobbyTeamBravo"),
					subtitle: room.titleParams.name,
					imageUrl: `${navIconUrl("lobbies")}.avif`,
				};
			}
			case "HELPDESK_POST":
			case "HELPDESK_NOTES": {
				return {
					title: t("common:chat.room.helpdesk", {
						id: room.titleParams.postId,
					}),
					subtitle: t("common:pages.helpdesk"),
					imageUrl: room.imageUrl ?? APP_ICON_URL,
				};
			}
		}
	};
}

/** Concise label for split view headers and tabs, e.g. "Match" / "Group". */
function roomShortLabel(room: ChatRoomListItem, t: TFunction<["common"]>) {
	switch (room.type) {
		case "SQ_GROUP":
			return t("common:chat.room.groupShort");
		case "TOURNAMENT_TEAM":
		case "LOBBY_TEAM":
			return t("common:chat.room.teamShort");
		case "LOBBY":
			return t("common:chat.room.lobby");
		case "TOURNAMENT_BROADCAST":
			return t("common:chat.room.broadcastShort");
		case "HELPDESK_POST":
		case "HELPDESK_NOTES":
			return t("common:pages.helpdesk");
		default:
			return t("common:chat.room.matchShort");
	}
}

function roomIsInactive(room: ChatRoomListItem) {
	return (
		room.inactive ||
		Temporal.Instant.compare(room.expiresAt, Temporal.Now.instant()) < 0
	);
}

function SidebarHeader(props: { onClose?: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<div class={styles.sidebarHeader}>
			<NavIconContainer>
				<MessageSquare size={18} />
			</NavIconContainer>
			<h2>{t("common:chat.sidebar.title")}</h2>
			{props.onClose ? (
				<button
					type="button"
					class={styles.closeButton}
					onClick={() => props.onClose?.()}
				>
					<X size={18} />
				</button>
			) : null}
		</div>
	);
}

function LoadingState(props: { onClose?: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<div class={styles.sidebar}>
			<SidebarHeader onClose={props.onClose} />
			<div class={styles.roomList}>
				<div class={styles.emptyState}>{t("common:chat.connecting")}</div>
			</div>
		</div>
	);
}

function RoomList(props: {
	onClose?: () => void;
	showInactive: boolean;
	setShowInactive: (update: (shown: boolean) => boolean) => void;
}) {
	const { t } = useTranslation(["common"]);
	const chatContext = useChatContext()!;
	const currentRouteChatRooms = useCurrentRouteChatRooms();

	// the context's copy of the room over the route's: it carries the live unread count
	const routeRooms = createMemo(() =>
		currentRouteChatRooms().flatMap((entry) => {
			const room = chatContext.roomForId(entry.room.id);
			return room ? [{ ...entry, room }] : [];
		}),
	);

	// rooms the active route opens together collapse into one entry opening the stacked split view
	const combinedRooms = createMemo(() => {
		const autoOpenRooms = routeRooms().filter((entry) => entry.autoOpen);
		return autoOpenRooms.length > 1 ? autoOpenRooms : [];
	});
	const combinedRoomIds = createMemo(
		() => new Set(combinedRooms().map((entry) => entry.room.id)),
	);

	// route rooms outside the user's own list (an observer's match chat, the
	// group chats a staff member may read) are surfaced on top of it, unless the
	// page shows them itself
	const pinnedRooms = createMemo(() =>
		routeRooms().filter(
			(entry) =>
				!entry.embedded &&
				!combinedRoomIds().has(entry.room.id) &&
				chatContext.rooms().every((own) => own.id !== entry.room.id),
		),
	);

	const standaloneRooms = createMemo(() =>
		chatContext.rooms().filter((room) => !combinedRoomIds().has(room.id)),
	);
	// an inactive room that got a new message surfaces in the normal list until read
	const activeRooms = createMemo(() =>
		standaloneRooms()
			.filter((room) => !roomIsInactive(room) || room.unreadCount > 0)
			.sort(byRecency),
	);
	const inactiveRooms = createMemo(() =>
		standaloneRooms()
			.filter((room) => roomIsInactive(room) && room.unreadCount === 0)
			.sort(byRecency),
	);

	const openRooms = (roomIds: number[]) => {
		for (const roomId of roomIds) {
			chatContext.ensureMessagesLoaded(roomId);
		}
		chatContext.setActiveRoomIds(roomIds);
	};

	const hasAnyRoom = () =>
		combinedRooms().length > 0 ||
		pinnedRooms().length > 0 ||
		standaloneRooms().length > 0;

	return (
		<div class={styles.sidebar}>
			<SidebarHeader onClose={props.onClose} />
			<div class={styles.roomList}>
				{!hasAnyRoom() ? (
					<div class={styles.emptyState}>
						{t("common:chat.sidebar.noActiveChats")}
					</div>
				) : (
					<>
						{combinedRooms().length > 0 ? (
							<CombinedRoomListItem
								rooms={combinedRooms().map((entry) => entry.room)}
								onClick={() =>
									openRooms(combinedRooms().map((entry) => entry.room.id))
								}
							/>
						) : null}
						<For each={pinnedRooms()} keyed={(entry) => entry.room.id}>
							{(entry) => (
								<RoomListItem
									room={entry().room}
									subtitle={entry().label}
									onClick={() => openRooms([entry().room.id])}
								/>
							)}
						</For>
						<For each={activeRooms()} keyed={(room) => room.id}>
							{(room) => (
								<RoomListItem
									room={room()}
									onClick={() => openRooms([room().id])}
								/>
							)}
						</For>
						{inactiveRooms().length > 0 ? (
							<>
								<button
									type="button"
									class={styles.inactiveToggle}
									onClick={() => props.setShowInactive((shown) => !shown)}
								>
									{props.showInactive ? (
										<ChevronDown size={14} />
									) : (
										<ChevronRight size={14} />
									)}
									{t("common:chat.sidebar.inactive")} ({inactiveRooms().length})
								</button>
								{props.showInactive ? (
									<For each={inactiveRooms()} keyed={(room) => room.id}>
										{(room) => (
											<RoomListItem
												room={room()}
												inactive
												onClick={() => openRooms([room().id])}
											/>
										)}
									</For>
								) : null}
							</>
						) : null}
					</>
				)}
			</div>
		</div>
	);
}

function RoomListItem(props: {
	room: ChatRoomListItem;
	inactive?: boolean;
	/** Names the room in place of its own subtitle, where that can't tell it apart. */
	subtitle?: string;
	onClick: () => void;
}) {
	const roomDisplay = useRoomDisplay();
	const { formatter: timestampFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});

	const display = () => roomDisplay(props.room);
	const subtitle = () => props.subtitle ?? display().subtitle;

	return (
		<ListItemButton
			class={clsx(styles.roomItem, props.inactive ? "opaque" : null)}
			onClick={() => props.onClick()}
		>
			<ListItemImage src={display().imageUrl} />
			<ListItemTexts>
				<ListItemTitle class={styles.roomName}>{display().title}</ListItemTitle>
				<ListItemSubtitle>{subtitle()}</ListItemSubtitle>
			</ListItemTexts>
			{props.room.unreadCount > 0 ? (
				<span class={styles.unreadBadge}>{props.room.unreadCount}</span>
			) : props.room.latestMessageAt !== null ? (
				<span class={styles.roomTimestamp}>
					{timestampFormatter().format(props.room.latestMessageAt)}
				</span>
			) : null}
		</ListItemButton>
	);
}

function CombinedRoomListItem(props: {
	rooms: ChatRoomListItem[];
	onClick: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const roomDisplay = useRoomDisplay();

	const display = () => roomDisplay(props.rooms[0]);
	const unread = () =>
		props.rooms.reduce((sum, room) => sum + room.unreadCount, 0);

	return (
		<ListItemButton class={styles.roomItem} onClick={() => props.onClick()}>
			<ListItemImage src={display().imageUrl} />
			<ListItemTexts>
				<ListItemTitle class={styles.roomName}>{display().title}</ListItemTitle>
				<ListItemSubtitle>
					{props.rooms.map((room) => roomShortLabel(room, t)).join(" · ")}
				</ListItemSubtitle>
			</ListItemTexts>
			{unread() > 0 ? <span class={styles.unreadBadge}>{unread()}</span> : null}
		</ListItemButton>
	);
}

function ChatView(props: { onClose?: () => void }) {
	const chatContext = useChatContext()!;

	// a room vanishing from the list is filtered out here before the provider
	// prunes it from `activeRoomIds`, so that write changes nothing downstream
	const activeRooms = createMemo(
		() =>
			chatContext
				.activeRoomIds()
				.map((roomId) => chatContext.roomForId(roomId))
				.filter((r): r is ChatRoomListItem => Boolean(r)),
		{
			equals: (a, b) => a.length === b.length && a.every((r, i) => r === b[i]),
		},
	);

	return (
		<>
			{activeRooms().length > 1 ? (
				<CombinedChatView rooms={activeRooms()} onClose={props.onClose} />
			) : (
				<SingleChatView room={activeRooms()[0]} onClose={props.onClose} />
			)}
		</>
	);
}

function SingleChatView(props: {
	room: ChatRoomListItem | undefined;
	onClose?: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const chatContext = useChatContext()!;
	const roomDisplay = useRoomDisplay();
	const currentRouteChatRooms = useCurrentRouteChatRooms();
	const routeLabel = () =>
		currentRouteChatRooms().find((entry) => entry.room.id === props.room?.id)
			?.label;

	const otherRoomsUnreadCount = () =>
		chatContext
			.rooms()
			.filter((candidate) => candidate.id !== props.room?.id)
			.reduce((sum, candidate) => sum + candidate.unreadCount, 0);

	const display = () => (props.room ? roomDisplay(props.room) : null);
	const subtitle = () => routeLabel() ?? display()?.subtitle;

	const headerContent = () => (
		<>
			{display() ? <ListItemImage src={display()!.imageUrl} /> : null}
			<div class={styles.chatHeaderInfo}>
				<span class={[styles.chatHeaderTitle, "truncate"]}>
					{display()?.title ?? t("common:chat.sidebar.title")}
				</span>
				{subtitle() ? (
					<span class={[styles.chatHeaderSubtitle, "truncate"]}>
						{subtitle()}
					</span>
				) : null}
			</div>
		</>
	);

	return (
		<div class={styles.sidebar}>
			<div class={styles.chatHeader}>
				<button
					type="button"
					class={styles.backButton}
					onClick={() => chatContext.setActiveRoomIds([])}
				>
					<ArrowLeft size={18} />
					{otherRoomsUnreadCount() > 0 ? (
						<span class={styles.backButtonBadge}>
							{otherRoomsUnreadCount()}
						</span>
					) : null}
				</button>
				{props.room?.url ? (
					<a href={props.room.url} class={styles.chatHeaderLink}>
						{headerContent()}
					</a>
				) : (
					<div class={styles.chatHeaderLink}>{headerContent()}</div>
				)}
				{props.onClose ? (
					<button
						type="button"
						class={styles.closeButton}
						onClick={() => props.onClose?.()}
					>
						<X size={18} />
					</button>
				) : null}
			</div>
			<div class={styles.chatContainer}>
				{/* keyed so switching rooms starts the scroller and its unseen state over */}
				<Show when={props.room?.id} keyed>
					{(_roomId) => <RoomChat room={props.room!} />}
				</Show>
			</div>
		</div>
	);
}

function CombinedChatView(props: {
	rooms: ChatRoomListItem[];
	onClose?: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const chatContext = useChatContext()!;
	const roomDisplay = useRoomDisplay();
	let splitView: HTMLDivElement | undefined;
	let tabBar: HTMLDivElement | undefined;

	const selectedRoomId = () =>
		props.rooms.find((room) => room.id === chatContext.selectedTabRoomId())
			?.id ?? props.rooms[0].id;
	const backgroundRoomIdsKey = createMemo(() =>
		props.rooms
			.filter((room) => room.id !== selectedRoomId())
			.map((room) => room.id)
			.join(","),
	);

	createEffect(backgroundRoomIdsKey, (key) => {
		if (!splitView || !tabBar) return;
		const observedTabBar = tabBar;

		const syncHiddenRoomIds = () => {
			const tabbed = getComputedStyle(observedTabBar).display !== "none";
			chatContext.setHiddenRoomIds(tabbed ? key.split(",").map(Number) : []);
		};

		syncHiddenRoomIds();
		const observer = new ResizeObserver(syncHiddenRoomIds);
		observer.observe(splitView);

		return () => {
			observer.disconnect();
			chatContext.setHiddenRoomIds([]);
		};
	});

	const display = () => roomDisplay(props.rooms[0]);
	const headerContent = () => (
		<>
			<ListItemImage src={display().imageUrl} />
			<div class={styles.chatHeaderInfo}>
				<span class={[styles.chatHeaderTitle, "truncate"]}>
					{display().title}
				</span>
				{display().subtitle ? (
					<span class={[styles.chatHeaderSubtitle, "truncate"]}>
						{display().subtitle}
					</span>
				) : null}
			</div>
		</>
	);

	return (
		<div class={styles.sidebar}>
			<div class={styles.chatHeader}>
				<button
					type="button"
					class={styles.backButton}
					onClick={() => chatContext.setActiveRoomIds([])}
				>
					<ArrowLeft size={18} />
				</button>
				{props.rooms[0].url ? (
					<a href={props.rooms[0].url} class={styles.chatHeaderLink}>
						{headerContent()}
					</a>
				) : (
					<div class={styles.chatHeaderLink}>{headerContent()}</div>
				)}
				{props.onClose ? (
					<button
						type="button"
						class={styles.closeButton}
						onClick={() => props.onClose?.()}
					>
						<X size={18} />
					</button>
				) : null}
			</div>
			<div ref={splitView} class={styles.splitView}>
				<SendouTabs
					selectedKey={roomTabId(selectedRoomId())}
					onSelectionChange={(key) => {
						const selected = props.rooms.find(
							(room) => roomTabId(room.id) === key,
						);
						if (selected) chatContext.setSelectedTabRoomId(selected.id);
					}}
					padded={false}
					class={styles.splitTabs}
				>
					<div ref={tabBar} class={styles.tabBar}>
						<SendouTabList fullWidth>
							<For each={props.rooms} keyed={(room) => room.id}>
								{(room) => (
									<SendouTab id={roomTabId(room().id)}>
										{roomShortLabel(room(), t)}
										{room().unreadCount > 0 ? (
											<span class={[styles.unreadBadge, styles.tabUnreadBadge]}>
												{room().unreadCount}
											</span>
										) : null}
									</SendouTab>
								)}
							</For>
						</SendouTabList>
					</div>
					<For each={props.rooms} keyed={(room) => room.id}>
						{(room) => (
							<SplitPanel
								room={room()}
								isSelected={room().id === selectedRoomId()}
								onFocus={() => chatContext.setSelectedTabRoomId(room().id)}
							/>
						)}
					</For>
				</SendouTabs>
			</div>
		</div>
	);
}

function roomTabId(roomId: number) {
	return `chat-room-${roomId}`;
}

/** One room of the split view, the primary (match) room on top. As tabs only the selected panel shows. */
function SplitPanel(props: {
	room: ChatRoomListItem;
	isSelected: boolean;
	onFocus: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const tabId = () => roomTabId(props.room.id);

	return (
		<div
			class={[
				styles.splitPanel,
				{ [styles.backgroundPanel]: !props.isSelected },
			]}
			role="tabpanel"
			id={`tabpanel-${tabId()}`}
			aria-labelledby={`tab-${tabId()}`}
			onFocusIn={() => props.onFocus()}
		>
			<div class={styles.splitPanelHeader}>{roomShortLabel(props.room, t)}</div>
			<div class={styles.chatContainer}>
				<RoomChat room={props.room} />
			</div>
		</div>
	);
}

function RoomChat(props: { room: ChatRoomListItem }) {
	const { t } = useTranslation(["common"]);
	const chatContext = useChatContext()!;
	const user = useUser();

	const expired = () =>
		Temporal.Instant.compare(props.room.expiresAt, Temporal.Now.instant()) < 0;
	const messages = () => chatContext.messagesForRoom(props.room.id);
	const firstUnreadMessageId = createMemo(() =>
		LogLayout.firstUnreadMessageId({
			messages: messages(),
			divider: chatContext.unreadDividerForRoom(props.room.id),
			ownUserId: user()?.id ?? 0,
		}),
	);

	return (
		<Errored fallback={<ChatLoadError />}>
			<Loading fallback={null}>
				<Chat
					messages={messages()}
					firstUnreadMessageId={firstUnreadMessageId()}
					onSend={(message) => chatContext.sendMessage(props.room.id, message)}
					onRetry={(publicId) =>
						chatContext.retryMessage(props.room.id, publicId)
					}
					onMarkRead={() => chatContext.markAllRead(props.room.id)}
					labelByUserId={props.room.labelByUserId}
					noteSentimentByUserId={props.room.noteSentimentByUserId}
					mentionableUsers={props.room.participants}
					messageMaxLength={messageMaxLength(props.room.type)}
					disabled={expired()}
					readOnly={!expired() && !props.room.canPost}
					readOnlyNote={
						props.room.type === "HELPDESK_POST" && props.room.inactive
							? t("common:chat.helpdeskResolved")
							: undefined
					}
				/>
			</Loading>
		</Errored>
	);
}

function ChatLoadError() {
	return (
		<div class={["stack sm items-center", styles.emptyState]}>
			Chat couldn't be loaded
			<SendouButton size="small" onClick={() => window.location.reload()}>
				Refresh page
			</SendouButton>
		</div>
	);
}

function byRecency(a: ChatRoomListItem, b: ChatRoomListItem) {
	const recency =
		(b.latestMessageAt?.epochMilliseconds ?? 0) -
		(a.latestMessageAt?.epochMilliseconds ?? 0);
	if (recency !== 0) return recency;

	return b.id - a.id;
}
