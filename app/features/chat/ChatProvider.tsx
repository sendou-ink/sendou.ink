import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createContext,
	createDeferred,
	createEffect,
	createMemo,
	createSignal,
	onSettled,
	Show,
	useContext,
} from "solid-js";
import type { LoggedInUser } from "~/features/auth/core/user";
import { eventsClient } from "~/features/events/events-client";
import {
	useEventStreamCatchUp,
	useEventsConnection,
} from "~/features/events/events-hooks";
import { chatRoomChannel } from "~/features/events/events-types";
import { usePresenceActivityPings } from "~/features/presence/presence-hooks";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useHydrated } from "~/hooks/useHydrated";
import { useLayoutSize } from "~/hooks/useLayoutSize";
import { useMatches } from "~/modules/page-routes/matches";
import { useSearchParam } from "~/modules/search-params/hooks";
import { isDeepEqual } from "~/utils/deep-equal";
import {
	type ChatSnapshot,
	chatClient,
	snapshotFromQueryData,
} from "./chat-client";
import {
	useHoldRevalidationsDuringSubmissions,
	useIsAttending,
	useServerRevalidationEvents,
} from "./chat-hooks";
import { pendingAuthor } from "./chat-pending-message";
import { chatSearchParams } from "./chat-search-params";
import type {
	ChatRoomListItem,
	ClientChatMessage,
	RouteChatRoom,
	UnreadDivider,
} from "./chat-types";

const EMPTY_MESSAGES: ClientChatMessage[] = [];
const EMPTY_ROOM_LIST: ChatRoomListItem[] = [];
const EMPTY_ROUTE_ROOMS: RouteChatRoom[] = [];

const SERVER_SNAPSHOT: ChatSnapshot = {
	roomsLoaded: false,
	rooms: [],
	roomsById: new Map(),
	observedRoomIds: new Set(),
	totalUnreadCount: 0,
	messagesByRoomId: new Map(),
	unreadDividerByRoomId: new Map(),
};

/** The chat state of the app shell; values that change are accessors, the lookups read reactively too. */
interface ChatContextValue {
	/** False until the first rooms fetch has landed. */
	roomsLoaded: Accessor<boolean>;
	rooms: Accessor<ChatRoomListItem[]>;
	/** Looks a room up from the list or the route-opened observed rooms (observer access). */
	roomForId: (roomId: number) => ChatRoomListItem | undefined;
	/** The route-opened rooms outside the user's own list, in the route's order. */
	observedRooms: Accessor<ChatRoomListItem[]>;
	messagesForRoom: (roomId: number) => ClientChatMessage[];
	/** What was unread as the room last came into view, for the "new messages" divider. */
	unreadDividerForRoom: (roomId: number) => UnreadDivider | undefined;
	/** Marks the room read right away and drops its "new messages" divider. */
	markAllRead: (roomId: number) => void;
	/** Fetches the room's history unless it is already loaded or loading. */
	ensureMessagesLoaded: (roomId: number) => void;
	/** Sends the message outside the router (no revalidation), rendering it optimistically until the echo or POST response confirms it. */
	sendMessage: (
		roomId: number,
		message: { publicId: string; contents: string },
	) => void;
	retryMessage: (roomId: number, publicId: string) => void;
	/** Active rooms out of sight (a background tab of the split view). */
	setHiddenRoomIds: (roomIds: number[]) => void;
	/** Embedded rooms the page has in sight, none until it tells. */
	setShownEmbeddedRoomIds: (roomIds: number[]) => void;
	totalUnreadCount: Accessor<number>;
	chatOpen: Accessor<boolean>;
	setChatOpen: (open: boolean) => void;
	/** Rooms on screen: none, one, or several (split view, the first being primary). */
	activeRoomIds: Accessor<number[]>;
	setActiveRoomIds: (roomIds: number[]) => void;
	/** The split view's selected tab, remembered while the chat is closed. Can name a room no longer active. */
	selectedTabRoomId: Accessor<number | null>;
	setSelectedTabRoomId: (roomId: number) => void;
	chatOpenRequest: Accessor<number>;
}

const ChatContext = createContext<ChatContextValue | null>(null);

/** The chat state, `null` for a logged out user (no provider below the root). */
export function useChatContext(): ChatContextValue | null {
	return useContext(ChatContext);
}

export function ChatProvider(props: {
	user?: LoggedInUser | null;
	/** The user's rooms as the `chatRoomList` query served them. */
	roomList?: ChatRoomListItem[];
	children: JSX.Element;
}) {
	return (
		<Show when={props.user} fallback={props.children}>
			{(user) => (
				<ChatProviderInner
					user={user()}
					roomList={props.roomList ?? EMPTY_ROOM_LIST}
				>
					{props.children}
				</ChatProviderInner>
			)}
		</Show>
	);
}

function ChatProviderInner(props: {
	user: LoggedInUser;
	roomList: ChatRoomListItem[];
	children: JSX.Element;
}) {
	const userId = createMemo(() => props.user.id);
	useEventsConnection(() => true);
	usePresenceActivityPings();
	useServerRevalidationEvents(userId);
	useHoldRevalidationsDuringSubmissions();

	const hydrated = useHydrated();
	const layoutSize = useLayoutSize();
	const routeRooms = useCurrentRouteChatRooms();
	// a revalidation handing over an equal list doesn't reach the client
	const roomList = createMemo(() => props.roomList, {
		equals: isDeepEqual,
	});

	const storeSnapshot = useExternalStore<ChatSnapshot>(
		chatClient.subscribe,
		chatClient.getSnapshot,
		() => SERVER_SNAPSHOT,
	);
	// the query data stands in until the live client holds it, so the page
	// arrives with its chat the way it will stay
	const loaderSnapshot = createMemo(() =>
		snapshotFromQueryData(roomList(), routeRooms()),
	);
	const chatSnapshot = createMemo(() =>
		storeSnapshot().roomsLoaded ? storeSnapshot() : loaderSnapshot(),
	);
	// every client change (a message, the query data it takes over) is a new
	// snapshot: readers of one part re-run only when that part changed
	const roomsLoaded = createMemo(() => chatSnapshot().roomsLoaded);
	const rooms = createMemo(() => chatSnapshot().rooms, {
		equals: isDeepEqual,
	});
	const observedRooms = createMemo(
		() => {
			const snapshot = chatSnapshot();

			return [...snapshot.observedRoomIds].flatMap((roomId) => {
				const room = snapshot.roomsById.get(roomId);
				return room ? [room] : [];
			});
		},
		{ equals: isDeepEqual },
	);
	const totalUnreadCount = createMemo(() => chatSnapshot().totalUnreadCount);

	createEffect(roomList, (list) => {
		chatClient.applyRoomList(list);
	});

	createEffect(routeRooms, (list) => {
		chatClient.applyRouteRooms(list);
	});

	createEffect(userId, (id) => {
		chatClient.start(id);
		return () => chatClient.stop();
	});

	// a page being left never reaches `stop()`, so the debounced read indicators
	// are posted while the document is still there to post them
	onSettled(() => {
		const flushReadsWhenHidden = () => {
			if (document.visibilityState === "visible") return;

			chatClient.flushReads();
		};

		window.addEventListener("pagehide", chatClient.flushReads);
		document.addEventListener("visibilitychange", flushReadsWhenHidden);
		return () => {
			window.removeEventListener("pagehide", chatClient.flushReads);
			document.removeEventListener("visibilitychange", flushReadsWhenHidden);
		};
	});

	useEventStreamCatchUp({
		enabled: () => true,
		onCatchUp: () => chatClient.catchUp(),
		// the query data is at most as old as the navigation that fetched it
		heldSince: performance.timeOrigin,
	});

	const autoOpenRoomIdsKey = createMemo(() =>
		routeRooms()
			.filter((room) => room.autoOpen)
			.map((room) => room.room.id)
			.join(","),
	);
	const embeddedRoomIdsKey = createMemo(() =>
		routeRooms()
			.filter((room) => room.embedded)
			.map((room) => room.room.id)
			.join(","),
	);
	const [shownEmbeddedRoomIds, setShownEmbeddedRoomIds] = createSignal<
		number[]
	>([], { ownedWrite: true });
	// null until the route sync has settled it
	const [chatOpenState, setChatOpenState] = createSignal<boolean | null>(null);
	// seeded from the route once, the route sync takes it from there
	const [activeRoomIds, setActiveRoomIds] = createSeededSignal<number[]>(() =>
		roomIdsFromKey(autoOpenRoomIdsKey()),
	);
	const [selectedTabRoomId, setSelectedTabRoomId] = createSignal<number | null>(
		null,
	);
	// the server renders a route's rooms open as the desktop layout has them
	// (smaller layouts hide the rail) and keeps them so until the route sync
	// settles it, sparing the desktop rail an unmount and remount on hydration
	const chatOpen = () =>
		chatOpenState() ??
		(autoOpenRoomIdsKey().length > 0 && layoutSize() === "desktop");

	// messages arriving to a room on screen (open in the chat or shown embedded
	// in the page) are read immediately instead of counting unread, but only while the
	// user pays attention to the tab (it is visible, focused and not idle). This
	// also reads the rooms as they open or as the user comes back, minus the ones
	// a view mounting in the same commit has hidden (a background tab)
	const attending = useIsAttending();
	createEffect(
		(): number[] =>
			attending()
				? [
						...(chatOpenState() ? activeRoomIds() : []),
						...roomIdsFromKey(embeddedRoomIdsKey()).filter((roomId) =>
							shownEmbeddedRoomIds().includes(roomId),
						),
					]
				: [],
		(roomIds) => {
			chatClient.setViewedRoomIds(roomIds);
		},
	);

	// a room that vanished from the list is one the user lost access to (e.g.
	// left the group) — close its open view. Only ever-listed rooms count: a
	// just-created room the query knows before the list does must not have
	// the view it just opened closed underneath it.
	let previouslyListedRoomIds = new Set<number>();
	createEffect(
		() => ({ isLoaded: roomsLoaded(), listed: rooms() }),
		({ isLoaded, listed }) => {
			if (!isLoaded) return;

			const listedRoomIds = new Set(listed.map((room) => room.id));
			const previouslyListed = previouslyListedRoomIds;
			previouslyListedRoomIds = listedRoomIds;

			setActiveRoomIds((active) => {
				const keptActiveRoomIds = active.filter(
					(roomId) =>
						!previouslyListed.has(roomId) || listedRoomIds.has(roomId),
				);
				return keptActiveRoomIds.length === active.length
					? active
					: keptActiveRoomIds;
			});
		},
	);

	const setChatOpen = (open: boolean) => {
		setChatOpenState(open);
		const currentRooms = rooms();
		if (!open || activeRoomIds().length > 0 || currentRooms.length !== 1) {
			return;
		}

		setActiveRoomIds([currentRooms[0].id]);
		chatClient.ensureMessagesLoaded(currentRooms[0].id);
	};

	useChatRouteSync({
		userId,
		hydrated,
		layoutSize,
		roomsLoaded,
		rooms,
		routeRooms,
		autoOpenRoomIdsKey,
		setActiveRoomIds,
		setChatOpenState,
	});

	const [chatOpenRequest, setChatOpenRequest] = createSignal(0);
	useOpenChatFromSearchParam({
		hydrated,
		roomsLoaded,
		chatSnapshot,
		routeRooms,
		autoOpenRoomIdsKey,
		openChat: (roomIds, selectedRoomId) => {
			for (const roomId of roomIds) {
				chatClient.ensureMessagesLoaded(roomId);
			}
			setActiveRoomIds(roomIds);
			setSelectedTabRoomId(selectedRoomId);
			setChatOpenState(true);
			setChatOpenRequest((request) => request + 1);
		},
	});

	const sendMessage = (
		roomId: number,
		message: { publicId: string; contents: string },
	) => {
		chatClient.send(roomId, { ...message, author: pendingAuthor(props.user) });
	};

	const contextValue: ChatContextValue = {
		roomsLoaded,
		rooms,
		roomForId: (roomId) => chatSnapshot().roomsById.get(roomId),
		observedRooms,
		messagesForRoom: (roomId) =>
			chatSnapshot().messagesByRoomId.get(roomId) ?? EMPTY_MESSAGES,
		unreadDividerForRoom: (roomId) =>
			chatSnapshot().unreadDividerByRoomId.get(roomId),
		markAllRead: chatClient.markAllRead,
		ensureMessagesLoaded: chatClient.ensureMessagesLoaded,
		sendMessage,
		retryMessage: chatClient.retry,
		setHiddenRoomIds: chatClient.setHiddenRoomIds,
		setShownEmbeddedRoomIds: (roomIds) => setShownEmbeddedRoomIds(roomIds),
		totalUnreadCount,
		chatOpen,
		setChatOpen,
		activeRoomIds,
		setActiveRoomIds: (roomIds) => setActiveRoomIds(roomIds),
		selectedTabRoomId,
		setSelectedTabRoomId: (roomId) => setSelectedTabRoomId(roomId),
		chatOpenRequest,
	};

	return <ChatContext value={contextValue}>{props.children}</ChatContext>;
}

function useOpenChatFromSearchParam(options: {
	hydrated: Accessor<boolean>;
	roomsLoaded: Accessor<boolean>;
	chatSnapshot: Accessor<ChatSnapshot>;
	routeRooms: Accessor<RouteChatRoom[]>;
	autoOpenRoomIdsKey: Accessor<string>;
	openChat: (roomIds: number[], selectedRoomId: number) => void;
}) {
	const [chatRoomId, setChatRoomId] = useSearchParam(chatSearchParams, "chat");

	// declared after the route sync so the room opened here is not replaced by the route's own; the rooms
	// are only looked at once a room is asked for and they have loaded
	createEffect(
		() => {
			const roomId = chatRoomId();
			if (roomId === null || !options.roomsLoaded() || !options.hydrated()) {
				return null;
			}

			return {
				roomId,
				// the client takes the route's rooms in an effect of its own, so its snapshot can lag this route by a flush
				isKnownRoom:
					options.chatSnapshot().roomsById.has(roomId) ||
					options.routeRooms().some((entry) => entry.room.id === roomId),
				autoOpenRoomIdsKey: options.autoOpenRoomIdsKey(),
			};
		},
		(request) => {
			if (!request) return;

			const { roomId, isKnownRoom, autoOpenRoomIdsKey } = request;
			setChatRoomId(null);
			if (!isKnownRoom) return;

			const autoOpenRoomIds = roomIdsFromKey(autoOpenRoomIdsKey);
			options.openChat(
				autoOpenRoomIds.includes(roomId) ? autoOpenRoomIds : [roomId],
				roomId,
			);
		},
	);
}

function useChatRouteSync(options: {
	userId: Accessor<number>;
	hydrated: Accessor<boolean>;
	layoutSize: Accessor<"mobile" | "tablet" | "desktop">;
	roomsLoaded: Accessor<boolean>;
	rooms: Accessor<ChatRoomListItem[]>;
	routeRooms: Accessor<RouteChatRoom[]>;
	autoOpenRoomIdsKey: Accessor<string>;
	setActiveRoomIds: (
		update: number[] | ((previous: number[]) => number[]),
	) => void;
	setChatOpenState: (
		update: boolean | null | ((previous: boolean | null) => boolean | null),
	) => void;
}) {
	// keys rather than the arrays themselves: a route revalidation hands over
	// equal-but-new query data that must not re-run the effects
	const routeRoomIdsKey = createMemo(() =>
		options
			.routeRooms()
			.map((room) => room.room.id)
			.join(","),
	);
	const location = useLocation();
	let previousRouteRoomIdsKey: string | null = null;
	let previousPathname: string | null = null;

	// revalidate broadcasts for the page's rooms (e.g. a score report on the
	// match the user is viewing) arrive on the rooms' topic channels
	createEffect(routeRoomIdsKey, (key) => {
		const unsubscribes = roomIdsFromKey(key).map((roomId) =>
			eventsClient.subscribeTopic(chatRoomChannel(roomId)),
		);
		return () => {
			for (const unsubscribe of unsubscribes) {
				unsubscribe();
			}
		};
	});

	createEffect(
		() => ({
			isHydrated: options.hydrated(),
			roomsLoaded: options.roomsLoaded(),
			rooms: options.rooms(),
			routeRoomIdsKey: routeRoomIdsKey(),
			autoOpenRoomIdsKey: options.autoOpenRoomIdsKey(),
			routeRooms: options.routeRooms(),
			pathname: location.pathname,
			userId: options.userId(),
			layoutSize: options.layoutSize(),
		}),
		(current) => {
			// the hydration render's layout size is the server's guess, so a room
			// opening on arrival waits for the real one
			if (!current.roomsLoaded || !current.isHydrated) return;

			options.setChatOpenState((open) => open ?? false);

			// route sync opens its own rooms directly: going through the context's
			// `setChatOpen` would read the stale `activeRoomIds` and auto-pick the
			// user's only listed room over the route's rooms
			const openChatForRooms = (roomIds: number[]) => {
				options.setActiveRoomIds(roomIds);
				options.setChatOpenState(true);
			};

			const autoOpenRoomIds = roomIdsFromKey(current.autoOpenRoomIdsKey);
			const routeRoomIdsChanged =
				previousRouteRoomIdsKey !== current.routeRoomIdsKey;
			previousRouteRoomIdsKey = current.routeRoomIdsKey;

			if (routeRoomIdsChanged) {
				// an observed room is only reachable from the route that surfaced it (an
				// admin reading a chat they are not in), so leaving that route closes it
				// and returns to the room list. Observed are the open rooms outside the
				// user's own list: the client takes the route's rooms in an effect of
				// its own, so its observed set can lag this route by a flush
				const routeRoomIds = new Set(roomIdsFromKey(current.routeRoomIdsKey));
				const listedRoomIds = new Set(current.rooms.map((room) => room.id));
				options.setActiveRoomIds((openRoomIds) => {
					const kept = openRoomIds.filter(
						(roomId) => routeRoomIds.has(roomId) || listedRoomIds.has(roomId),
					);
					return kept.length === openRoomIds.length ? openRoomIds : kept;
				});

				// the page's query can know about a just-created room of the user's own before
				// the room list does: refetched so it gets listed rather than merely observed
				const unlistedOwnRoom = current.routeRooms.find(
					(entry) =>
						entry.room.participantUserIds.includes(current.userId) &&
						!current.rooms.some((room) => room.id === entry.room.id),
				);
				if (unlistedOwnRoom) {
					void chatClient.refreshRooms();
				}
			}

			if (autoOpenRoomIds.length > 0) {
				if (!routeRoomIdsChanged) return;

				options.setActiveRoomIds(autoOpenRoomIds);
				// a room opening on arrival brings its history along; one that did not
				// (an older query response) is fetched
				for (const entry of current.routeRooms) {
					if (entry.autoOpen && entry.messages === null) {
						chatClient.ensureMessagesLoaded(entry.room.id);
					}
				}
				if (current.layoutSize === "desktop") {
					openChatForRooms(autoOpenRoomIds);
				}
				return;
			}

			const pathnameChanged = previousPathname !== current.pathname;
			previousPathname = current.pathname;
			if (!pathnameChanged) return;

			// a room the page embeds is already on screen
			const matchedRoom = current.rooms.find(
				(room) =>
					room.url === current.pathname &&
					room.participantUserIds.includes(current.userId) &&
					!current.routeRooms.some(
						(entry) => entry.embedded && entry.room.id === room.id,
					),
			);
			if (!matchedRoom) return;

			options.setActiveRoomIds([matchedRoom.id]);
			chatClient.ensureMessagesLoaded(matchedRoom.id);
			if (current.layoutSize === "desktop") {
				openChatForRooms([matchedRoom.id]);
			}
		},
	);
}

/**
 * Chat rooms the current route surfaces (the `chatRooms` of its `route` export). `autoOpen`
 * ones open for the viewer (a SendouQ match opens match chat and group chat as one split view); the rest are only
 * listed for the viewer to open (staff reading group chats of a match they are not in). An accessor.
 */
export function useCurrentRouteChatRooms(): Accessor<RouteChatRoom[]> {
	const matches = useMatches();
	const location = useLocation();

	const roomsOfPage = createMemo(() => {
		const match = matches().find(({ info }) => info?.chatRooms);
		const readChatRooms = match?.info?.chatRooms;
		if (!match || !readChatRooms) return () => EMPTY_ROUTE_ROOMS;

		const { params } = match;

		// deferred, as the rooms are kept live
		return createDeferred(() =>
			// the chat is no part of the page, a failed read leaves it without the page's rooms
			readChatRooms(params, location).then(
				(rooms) => (rooms.length > 0 ? rooms : EMPTY_ROUTE_ROOMS),
				() => EMPTY_ROUTE_ROOMS,
			),
		);
	});

	// a revalidation handing over equal rooms is no change
	return createMemo(() => roomsOfPage()(), { equals: isDeepEqual });
}

function roomIdsFromKey(key: string) {
	return key ? key.split(",").map(Number) : [];
}
