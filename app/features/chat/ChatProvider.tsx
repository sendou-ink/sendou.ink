import * as React from "react";
import { useLocation, useMatches } from "react-router";
import { eventsClient } from "~/features/events/events-client";
import {
	useEventStreamCatchUp,
	useEventsConnection,
} from "~/features/events/events-hooks";
import { chatRoomChannel } from "~/features/events/events-types";
import { usePresenceActivityPings } from "~/features/presence/presence-hooks";
import { useHydrated } from "~/hooks/useHydrated";
import { useLatestRef } from "~/hooks/useLatestRef";
import { type LayoutSize, useLayoutSize } from "~/hooks/useLayoutSize";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { LoggedInUser } from "~/root";
import {
	type ChatSnapshot,
	chatClient,
	snapshotFromLoaderData,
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
const getServerSnapshot = () => SERVER_SNAPSHOT;

interface ChatContextValue {
	/** False until the first rooms fetch has landed. */
	roomsLoaded: boolean;
	rooms: ChatRoomListItem[];
	/** Looks a room up from the list or the route-opened observed rooms (observer access). */
	roomForId: (roomId: number) => ChatRoomListItem | undefined;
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
	/** Active rooms out of sight (a background tab of the split view), stable across renders. */
	setHiddenRoomIds: (roomIds: number[]) => void;
	totalUnreadCount: number;
	chatOpen: boolean;
	setChatOpen: (open: boolean) => void;
	/** Rooms on screen: none, one, or several (split view, the first being primary). */
	activeRoomIds: number[];
	setActiveRoomIds: (roomIds: number[]) => void;
	/** The split view's selected tab, remembered while the chat is closed. Can name a room no longer active. */
	selectedTabRoomId: number | null;
	setSelectedTabRoomId: (roomId: number) => void;
	chatOpenRequest: number;
}

const ChatContext = React.createContext<ChatContextValue | null>(null);

export function useChatContext(): ChatContextValue | null {
	return React.useContext(ChatContext);
}

export function ChatProvider({
	user,
	roomList,
	children,
}: {
	user?: LoggedInUser | null;
	/** The user's rooms as the root loader served them. */
	roomList?: ChatRoomListItem[];
	children: React.ReactNode;
}) {
	if (!user) {
		return <>{children}</>;
	}

	return (
		<ChatProviderInner user={user} roomList={roomList ?? EMPTY_ROOM_LIST}>
			{children}
		</ChatProviderInner>
	);
}

function ChatProviderInner({
	user,
	roomList,
	children,
}: {
	user: LoggedInUser;
	roomList: ChatRoomListItem[];
	children: React.ReactNode;
}) {
	useEventsConnection(true);
	usePresenceActivityPings();
	useServerRevalidationEvents(user.id);

	const hydrated = useHydrated();
	const layoutSize = useLayoutSize();
	const routeRooms = useCurrentRouteChatRooms();

	const storeSnapshot = React.useSyncExternalStore(
		chatClient.subscribe,
		chatClient.getSnapshot,
		getServerSnapshot,
	);
	// the loader data stands in until the live client holds it, so the page
	// arrives with its chat the way it will stay; memoized to keep the effects
	// depending on it off the render loop
	const loaderSnapshot = React.useMemo(
		() => snapshotFromLoaderData(roomList, routeRooms),
		[roomList, routeRooms],
	);
	const snapshot = storeSnapshot.roomsLoaded ? storeSnapshot : loaderSnapshot;

	React.useEffect(() => {
		chatClient.applyRoomList(roomList);
	}, [roomList]);

	React.useEffect(() => {
		chatClient.applyRouteRooms(routeRooms);
	}, [routeRooms]);

	React.useEffect(() => {
		chatClient.start(user.id);
		return () => chatClient.stop();
	}, [user.id]);

	// a page being left never reaches `stop()`, so the debounced read indicators
	// are posted while the document is still there to post them
	React.useEffect(() => {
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
	}, []);

	useEventStreamCatchUp({
		enabled: true,
		onCatchUp: () => chatClient.catchUp(),
		// the loader data is at most as old as the navigation that fetched it
		heldSince: performance.timeOrigin,
	});

	const autoOpenRoomIdsKey = routeRooms
		.filter((room) => room.autoOpen)
		.map((room) => room.room.id)
		.join(",");
	const embeddedRoomIdsKey = routeRooms
		.filter((room) => room.embedded)
		.map((room) => room.room.id)
		.join(",");
	// null until the route sync has settled it
	const [chatOpenState, setChatOpenState] = React.useState<boolean | null>(
		null,
	);
	const [activeRoomIds, setActiveRoomIds] = React.useState<number[]>(() =>
		roomIdsFromKey(autoOpenRoomIdsKey),
	);
	const [selectedTabRoomId, setSelectedTabRoomId] = React.useState<
		number | null
	>(null);
	// the server renders a route's rooms open as the desktop layout has them
	// (smaller layouts hide the rail) and keeps them so until the route sync
	// settles it, sparing the desktop rail an unmount and remount on hydration
	const chatOpen =
		chatOpenState ??
		(autoOpenRoomIdsKey.length > 0 && layoutSize === "desktop");

	// messages arriving to a room on screen (open in the chat or embedded in the
	// page) are read immediately instead of counting unread, but only while the
	// user pays attention to the tab (it is visible, focused and not idle). This
	// also reads the rooms as they open or as the user comes back, minus the ones
	// a view mounting in the same commit has hidden (a background tab)
	const attending = useIsAttending();
	React.useEffect(() => {
		if (!attending) {
			chatClient.setViewedRoomIds([]);
			return;
		}

		chatClient.setViewedRoomIds([
			...(chatOpenState ? activeRoomIds : []),
			...roomIdsFromKey(embeddedRoomIdsKey),
		]);
	}, [chatOpenState, attending, activeRoomIds, embeddedRoomIdsKey]);

	const rooms = snapshot.rooms;

	// a room that vanished from the list is one the user lost access to (e.g.
	// left the group) — close its open view. Only ever-listed rooms count: a
	// just-created room the loader knows before the list does must not have
	// the view it just opened closed underneath it.
	const previouslyListedRoomIdsRef = React.useRef(new Set<number>());
	React.useEffect(() => {
		if (!snapshot.roomsLoaded) return;

		const listedRoomIds = new Set(rooms.map((room) => room.id));
		const previouslyListed = previouslyListedRoomIdsRef.current;
		previouslyListedRoomIdsRef.current = listedRoomIds;

		const keptActiveRoomIds = activeRoomIds.filter(
			(roomId) => !previouslyListed.has(roomId) || listedRoomIds.has(roomId),
		);
		if (keptActiveRoomIds.length !== activeRoomIds.length) {
			setActiveRoomIds(keptActiveRoomIds);
		}
	}, [snapshot.roomsLoaded, rooms, activeRoomIds]);

	const setChatOpen = (open: boolean) => {
		setChatOpenState(open);
		if (!open || activeRoomIds.length > 0 || rooms.length !== 1) return;

		setActiveRoomIds([rooms[0].id]);
		chatClient.ensureMessagesLoaded(rooms[0].id);
	};

	useChatRouteSync({
		userId: user.id,
		hydrated,
		layoutSize,
		roomsLoaded: snapshot.roomsLoaded,
		rooms,
		observedRoomIds: snapshot.observedRoomIds,
		routeRooms,
		autoOpenRoomIdsKey,
		setActiveRoomIds,
		setChatOpenState,
	});

	const [chatOpenRequest, setChatOpenRequest] = React.useState(0);
	useOpenChatFromSearchParam({
		hydrated,
		roomsLoaded: snapshot.roomsLoaded,
		roomsById: snapshot.roomsById,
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
		chatClient.send(roomId, { ...message, author: pendingAuthor(user) });
	};

	const contextValue: ChatContextValue = {
		roomsLoaded: snapshot.roomsLoaded,
		rooms,
		roomForId: (roomId) => snapshot.roomsById.get(roomId),
		messagesForRoom: (roomId) =>
			snapshot.messagesByRoomId.get(roomId) ?? EMPTY_MESSAGES,
		unreadDividerForRoom: (roomId) =>
			snapshot.unreadDividerByRoomId.get(roomId),
		markAllRead: chatClient.markAllRead,
		ensureMessagesLoaded: chatClient.ensureMessagesLoaded,
		sendMessage,
		retryMessage: chatClient.retry,
		setHiddenRoomIds: chatClient.setHiddenRoomIds,
		totalUnreadCount: snapshot.totalUnreadCount,
		chatOpen,
		setChatOpen,
		activeRoomIds,
		setActiveRoomIds,
		selectedTabRoomId,
		setSelectedTabRoomId,
		chatOpenRequest,
	};

	return (
		<ChatContext.Provider value={contextValue}>
			<SubmissionRevalidationHold />
			{children}
		</ChatContext.Provider>
	);
}

// own component so fetcher state changes don't re-render the whole provider
function SubmissionRevalidationHold() {
	useHoldRevalidationsDuringSubmissions();

	return null;
}

function useOpenChatFromSearchParam({
	hydrated,
	roomsLoaded,
	roomsById,
	autoOpenRoomIdsKey,
	openChat,
}: {
	hydrated: boolean;
	roomsLoaded: boolean;
	roomsById: ReadonlyMap<number, ChatRoomListItem>;
	autoOpenRoomIdsKey: string;
	openChat: (roomIds: number[], selectedRoomId: number) => void;
}) {
	const [chatRoomId, setChatRoomId] = useSearchParam(chatSearchParams, "chat");
	const openChatRef = useLatestRef(openChat);

	// declared after the route sync so the room opened here is not replaced by the route's own
	React.useEffect(() => {
		if (chatRoomId === null || !roomsLoaded || !hydrated) return;

		setChatRoomId(null);
		if (!roomsById.has(chatRoomId)) return;

		const autoOpenRoomIds = roomIdsFromKey(autoOpenRoomIdsKey);
		openChatRef.current(
			autoOpenRoomIds.includes(chatRoomId) ? autoOpenRoomIds : [chatRoomId],
			chatRoomId,
		);
	}, [
		chatRoomId,
		roomsLoaded,
		hydrated,
		roomsById,
		autoOpenRoomIdsKey,
		setChatRoomId,
	]);
}

function useChatRouteSync({
	userId,
	hydrated,
	layoutSize,
	roomsLoaded,
	rooms,
	observedRoomIds,
	routeRooms,
	autoOpenRoomIdsKey,
	setActiveRoomIds,
	setChatOpenState,
}: {
	userId: number;
	hydrated: boolean;
	layoutSize: LayoutSize;
	roomsLoaded: boolean;
	rooms: ChatRoomListItem[];
	observedRoomIds: ReadonlySet<number>;
	routeRooms: RouteChatRoom[];
	autoOpenRoomIdsKey: string;
	setActiveRoomIds: React.Dispatch<React.SetStateAction<number[]>>;
	setChatOpenState: React.Dispatch<React.SetStateAction<boolean | null>>;
}) {
	// keys rather than the arrays themselves: a route revalidation hands over
	// equal-but-new loader data that must not re-run the effects
	const routeRoomIdsKey = routeRooms.map((room) => room.room.id).join(",");
	const routeRoomsRef = useLatestRef(routeRooms);
	const { pathname } = useLocation();
	const previousRouteRoomIdsKeyRef = React.useRef<string | null>(null);
	const previousPathnameRef = React.useRef<string | null>(null);

	// revalidate broadcasts for the page's rooms (e.g. a score report on the
	// match the user is viewing) arrive on the rooms' topic channels
	React.useEffect(() => {
		const unsubscribes = roomIdsFromKey(routeRoomIdsKey).map((roomId) =>
			eventsClient.subscribeTopic(chatRoomChannel(roomId)),
		);
		return () => {
			for (const unsubscribe of unsubscribes) {
				unsubscribe();
			}
		};
	}, [routeRoomIdsKey]);

	React.useEffect(() => {
		// the hydration render's layout size is the server's guess, so a room
		// opening on arrival waits for the real one
		if (!roomsLoaded || !hydrated) return;

		setChatOpenState((open) => open ?? false);

		// route sync opens its own rooms directly: going through the context's
		// `setChatOpen` would read the previous render's empty `activeRoomIds` and
		// auto-pick the user's only listed room over the route's rooms
		const openChatForRooms = (roomIds: number[]) => {
			setActiveRoomIds(roomIds);
			setChatOpenState(true);
		};

		const autoOpenRoomIds = roomIdsFromKey(autoOpenRoomIdsKey);
		const routeRoomIdsChanged =
			previousRouteRoomIdsKeyRef.current !== routeRoomIdsKey;
		previousRouteRoomIdsKeyRef.current = routeRoomIdsKey;

		if (routeRoomIdsChanged) {
			// an observed room is only reachable from the route that surfaced it (an
			// admin reading a chat they are not in), so leaving that route closes it
			// and returns to the room list
			const routeRoomIds = new Set(roomIdsFromKey(routeRoomIdsKey));
			setActiveRoomIds((openRoomIds) => {
				const kept = openRoomIds.filter(
					(roomId) => routeRoomIds.has(roomId) || !observedRoomIds.has(roomId),
				);
				return kept.length === openRoomIds.length ? openRoomIds : kept;
			});

			// the loader can know about a just-created room of the user's own before
			// the room list does: refetched so it gets listed rather than merely observed
			const unlistedOwnRoom = routeRoomsRef.current.find(
				(entry) =>
					entry.room.participantUserIds.includes(userId) &&
					!rooms.some((room) => room.id === entry.room.id),
			);
			if (unlistedOwnRoom) {
				void chatClient.refreshRooms();
			}
		}

		if (autoOpenRoomIds.length > 0) {
			if (!routeRoomIdsChanged) return;

			setActiveRoomIds(autoOpenRoomIds);
			// a room opening on arrival brings its history along; one that did not
			// (an older loader response) is fetched
			for (const entry of routeRoomsRef.current) {
				if (entry.autoOpen && entry.messages === null) {
					chatClient.ensureMessagesLoaded(entry.room.id);
				}
			}
			if (layoutSize === "desktop") {
				openChatForRooms(autoOpenRoomIds);
			}
			return;
		}

		const pathnameChanged = previousPathnameRef.current !== pathname;
		previousPathnameRef.current = pathname;
		if (!pathnameChanged) return;

		// a room the page embeds is already on screen
		const matchedRoom = rooms.find(
			(room) =>
				room.url === pathname &&
				room.participantUserIds.includes(userId) &&
				!routeRoomsRef.current.some(
					(entry) => entry.embedded && entry.room.id === room.id,
				),
		);
		if (!matchedRoom) return;

		setActiveRoomIds([matchedRoom.id]);
		chatClient.ensureMessagesLoaded(matchedRoom.id);
		if (layoutSize === "desktop") {
			openChatForRooms([matchedRoom.id]);
		}
	}, [
		hydrated,
		roomsLoaded,
		routeRoomIdsKey,
		autoOpenRoomIdsKey,
		pathname,
		rooms,
		observedRoomIds,
		userId,
		setActiveRoomIds,
		setChatOpenState,
		layoutSize,
	]);
}

/**
 * Chat rooms the current route surfaces (loader `chatRooms`). `autoOpen` ones open for the viewer
 * (a SendouQ match opens match chat and group chat as one split view); the rest are only listed
 * for the viewer to open (staff reading group chats of a match they are not in).
 */
export function useCurrentRouteChatRooms(): RouteChatRoom[] {
	const matches = useMatches();

	for (const match of matches) {
		const matchData = match.loaderData as
			| { chatRooms?: RouteChatRoom[] }
			| undefined;
		if (matchData?.chatRooms && matchData.chatRooms.length > 0) {
			return matchData.chatRooms;
		}
	}

	return EMPTY_ROUTE_ROOMS;
}

function roomIdsFromKey(key: string) {
	return key ? key.split(",").map(Number) : [];
}
