import { revalidate } from "@solidjs/router";
import * as R from "remeda";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	onCleanup,
	onSettled,
} from "solid-js";
import {
	useEventStreamCatchUp,
	useEventsTopic,
	useServerEventListener,
} from "~/features/events/events-hooks";
import { useMatches } from "~/glue/matches";
import { useNavigationType } from "~/glue/navigation-type";
import { useExternalStore } from "~/hooks/useExternalStore";
import { pendingMutations } from "~/hooks/useMutation";
import { logger } from "~/utils/logger";
import { getSessionId } from "~/utils/session-id";
import { useUser } from "../auth/core/user";
import * as chatQueries from "./api/chat-queries";
import type { ClientChatMessage, CustomChatImage } from "./chat-types";
import * as Attention from "./core/Attention";
import {
	holdRevalidations,
	liveQueryKeys,
	revalidateWithScope,
	scheduleBroadcastRevalidation,
	skipsRevalidationInFlight,
	trackLiveQueryKeys,
} from "./revalidation-scope";

// increasing this = scrolling happens even when scrolled more upwards
const THRESHOLD = 100;
// how long after wheel/touch/keyboard input a scroll event still counts as user-initiated
const USER_SCROLL_INTENT_MS = 150;
// room left above the message the view is held at (the first unread, a jumped-to one)
const ANCHOR_MARGIN = 8;

// browser only: written once a chat box asks for them, so the server always renders none; cleared when the
// last chat unmounts, from its cleanup
const [ownCustomImages, setOwnCustomImages] = createSignal<{
	userId: number;
	images: { stickers: CustomChatImage[]; emotes: CustomChatImage[] };
} | null>(null, { ownedWrite: true });
let ownCustomImagesRequest: { userId: number } | null = null;
let ownCustomImagesUsers = 0;

/** Keeps a chat log scrolled to its end (or the given anchor) as messages arrive and rows are measured. `firstUnseenMessageId` is an accessor. */
export function useChatAutoScroll(
	messages: Accessor<ClientChatMessage[]>,
	ref: Accessor<HTMLElement | undefined>,
	options: {
		firstUnreadMessageId?: Accessor<number | null>;
		firstUnreadOffset?: () => number | null;
	} = {},
) {
	const user = useUser();
	/** The first message that arrived while the user was scrolled up, `null` once they reach the end. */
	const [firstUnseenMessageId, setFirstUnseenMessageId] = createSignal<
		number | null
	>(null);
	let pinnedToBottom = true;
	/** Where the view is held (the first unread, a jumped-to message) until the user scrolls, while the virtualizer measures the rows above it. */
	let anchorOffset: (() => number | null) | null = null;
	let lastUserScrollIntent = Number.NEGATIVE_INFINITY;
	let isPointerDown = false;
	let lastStableScrollTop = 0;

	const scrollToBottom = () => {
		const messagesContainer = ref();
		if (!messagesContainer) return;

		pinnedToBottom = true;
		anchorOffset = null;
		messagesContainer.scrollTop = messagesContainer.scrollHeight;
		setFirstUnseenMessageId(null);
	};

	const scrollToAnchor = () => scrollToAnchorAt(anchorOffset?.() ?? null);

	const scrollToAnchorAt = (offset: number | null) => {
		const messagesContainer = ref();
		if (!messagesContainer || offset === null) return;

		const bottom =
			messagesContainer.scrollHeight - messagesContainer.clientHeight;
		const top = R.clamp(offset - ANCHOR_MARGIN, { min: 0, max: bottom });

		pinnedToBottom = top >= bottom;
		messagesContainer.scrollTop = top;
	};

	onSettled(() => {
		const messagesContainer = ref()!;

		function markUserScrollIntent() {
			lastUserScrollIntent = performance.now();
		}
		function handlePointerDown() {
			isPointerDown = true;
		}
		function handlePointerUp() {
			isPointerDown = false;
		}

		function handleScroll() {
			const isUserScroll =
				isPointerDown ||
				performance.now() - lastUserScrollIntent < USER_SCROLL_INTENT_MS;
			const isScrolledToBottom =
				messagesContainer.scrollTop + messagesContainer.clientHeight >=
				messagesContainer.scrollHeight - THRESHOLD;

			// a virtualizer relayout can reset the scroll position to the top
			// whenever the message collection changes; undo those resets so
			// they neither unpin the auto scroll nor yank the user out of the
			// history they were reading
			if (isUserScroll) {
				anchorOffset = null;
			} else {
				if (anchorOffset) {
					scrollToAnchor();
					return;
				}
				if (pinnedToBottom && !isScrolledToBottom) {
					messagesContainer.scrollTop = messagesContainer.scrollHeight;
					return;
				}
				if (
					!pinnedToBottom &&
					messagesContainer.scrollTop === 0 &&
					lastStableScrollTop > 0
				) {
					messagesContainer.scrollTop = lastStableScrollTop;
					return;
				}
			}

			pinnedToBottom = isScrolledToBottom;
			lastStableScrollTop = messagesContainer.scrollTop;
			if (isScrolledToBottom) {
				setFirstUnseenMessageId(null);
			}
		}

		messagesContainer.addEventListener("wheel", markUserScrollIntent, {
			passive: true,
		});
		messagesContainer.addEventListener("touchmove", markUserScrollIntent, {
			passive: true,
		});
		messagesContainer.addEventListener("keydown", markUserScrollIntent);
		messagesContainer.addEventListener("pointerdown", handlePointerDown);
		window.addEventListener("pointerup", handlePointerUp);
		messagesContainer.addEventListener("scroll", handleScroll);

		return () => {
			messagesContainer.removeEventListener("wheel", markUserScrollIntent);
			messagesContainer.removeEventListener("touchmove", markUserScrollIntent);
			messagesContainer.removeEventListener("keydown", markUserScrollIntent);
			messagesContainer.removeEventListener("pointerdown", handlePointerDown);
			window.removeEventListener("pointerup", handlePointerUp);
			messagesContainer.removeEventListener("scroll", handleScroll);
		};
	});

	const hasMessages = createMemo(() => messages().length > 0);

	// the virtualizer resizes the content asynchronously as it measures rows, and the log
	// itself shrinks when a mobile keyboard opens, both without scroll events, so keep the
	// view glued to where it is pinned
	createEffect(hasMessages, (has) => {
		if (!has) return;

		const messagesContainer = ref();
		const scrollContent = messagesContainer?.firstElementChild;
		if (!messagesContainer || !scrollContent) return;

		const observer = new ResizeObserver(() => {
			if (anchorOffset) {
				scrollToAnchor();
			} else if (pinnedToBottom) {
				messagesContainer.scrollTop = messagesContainer.scrollHeight;
			}
		});
		observer.observe(scrollContent);
		observer.observe(messagesContainer);

		return () => observer.disconnect();
	});

	const latestMessagePublicId = createMemo(() => messages().at(-1)?.publicId);
	const latestMessageId = createMemo(() => messages().at(-1)?.id);
	const latestMessageIsOwn = createMemo(() => {
		const currentUser = user();
		return (
			currentUser !== undefined &&
			messages().at(-1)?.authorUserId === currentUser.id
		);
	});

	createEffect(
		() => ({
			publicId: latestMessagePublicId(),
			id: latestMessageId(),
			isOwn: latestMessageIsOwn(),
		}),
		({ publicId, id, isOwn }) => {
			if (!publicId) return;

			const messagesContainer = ref();
			const everyMessageFits =
				messagesContainer !== undefined &&
				messagesContainer.scrollHeight <= messagesContainer.clientHeight;

			if (isOwn || pinnedToBottom || everyMessageFits) {
				scrollToBottom();
			} else if (id !== undefined) {
				setFirstUnseenMessageId((previous) => previous ?? id);
			}
		},
	);

	const firstUnreadMessageId = createMemo(
		() => options.firstUnreadMessageId?.() ?? null,
	);
	const firstUnreadAnchor = () => options.firstUnreadOffset?.() ?? null;
	// the offset is read here, not in the effect, but only a new unread message moves the view
	let anchoredUnreadMessageId: number | null = null;
	createEffect(
		() => {
			const messageId = firstUnreadMessageId();
			return {
				messageId,
				offset: messageId === null ? null : firstUnreadAnchor(),
			};
		},
		({ messageId, offset }) => {
			if (messageId === anchoredUnreadMessageId) return;
			anchoredUnreadMessageId = messageId;

			if (messageId === null) {
				if (anchorOffset === firstUnreadAnchor) {
					anchorOffset = null;
				}
				return;
			}

			anchorOffset = firstUnreadAnchor;
			scrollToAnchorAt(offset);
		},
	);

	const scrollToOffset = (getOffset: () => number | null) => {
		anchorOffset = getOffset;
		scrollToAnchor();
	};

	/** Keeps the row starting at `rowStart()` where it is on screen while the rows above it change height. */
	const holdRowInView = (rowStart: () => number | null) => {
		const messagesContainer = ref();
		const startNow = rowStart();
		if (!messagesContainer || startNow === null) return;

		const distanceFromTop = startNow - messagesContainer.scrollTop;
		scrollToOffset(() => {
			const start = rowStart();
			return start === null ? null : start - distanceFromTop + ANCHOR_MARGIN;
		});
	};

	return {
		firstUnseenMessageId,
		dismissUnseenMessages: () => setFirstUnseenMessageId(null),
		scrollToBottom,
		scrollToOffset,
		holdRowInView,
	};
}

/**
 * Subscribes the page to a server event topic (a pure fan-out channel: no metadata, participants
 * or history) so `revalidate` broadcasts to it revalidate loaders. `connected=false` opts out,
 * e.g. once a tournament is finalized.
 */
export function useTopicRevalidation(
	topic: Accessor<string>,
	connected: Accessor<boolean> = () => true,
) {
	useLiveRevalidation(connected);
	useEventsTopic(topic, connected);
}

/**
 * Has broadcast revalidations refresh the queries of these keys (`queries.x.key`) while the calling component is
 * mounted, as they refresh the loaders of the routes on screen: for a page whose data comes from queries. Also
 * refetches them when the event stream reconnects, and when a back/forward navigation comes back to them (the router
 * serves those from its cache at any age), as broadcasts sent meanwhile are lost. The broadcasts still have to reach
 * the page: through a topic (`useEventsTopic`) or its chat room.
 */
export function useLiveQueries(keys: string[]) {
	useLiveRevalidation();
	const navigationType = useNavigationType();

	onSettled(() => {
		const { missedKeys, release } = trackLiveQueryKeys(keys);
		if (navigationType() === "POP" && missedKeys.length > 0) {
			void revalidate(missedKeys);
		}

		return release;
	});
}

/** @internal */
export function useLiveRevalidation(enabled: Accessor<boolean> = () => true) {
	const user = useUser();
	const revalidateLoaders = useRevalidateLoaders();

	useEventStreamCatchUp({
		// a logged out visitor has no event stream to miss broadcasts from in the first
		// place, and revalidating for them would only add load
		enabled: () => enabled() && user() !== undefined,
		// the catch-up itself is already jittered, so it does not go through the
		// broadcast scheduler on top of that
		onCatchUp: () => revalidateWithScope(revalidateLoaders, undefined),
	});
}

/** Handles SSE `revalidate` events: schedules a loader revalidation, skipping broadcasts this tab caused (its submission already reran the loaders). The user's other tabs and devices do revalidate. */
export function useServerRevalidationEvents(userId: Accessor<number>) {
	const revalidateLoaders = useRevalidateLoaders();

	useServerEventListener((event) => {
		if (event.kind !== "revalidate") return;

		if (
			event.authorUserId === userId() &&
			event.authorSessionId === getSessionId()
		) {
			return;
		}

		// jittered so a broadcast fanning out to a whole room does not make
		// every subscribed client refetch in the same instant
		scheduleBroadcastRevalidation(revalidateLoaders, event.scope);
	});
}

/** Holds broadcast revalidations while any mutation is in flight (fetcher submissions hold them themselves). */
export function useHoldRevalidationsDuringSubmissions() {
	const isSubmitting = createMemo(() => pendingMutations() > 0);

	createEffect(isSubmitting, (submitting) => {
		if (!submitting) return;

		return holdRevalidations();
	});
}

/** Whether the user is paying attention to this tab right now, `false` on the server and the hydration render. */
export function useIsAttending(): Accessor<boolean> {
	return useExternalStore(
		Attention.tracker.subscribe,
		Attention.tracker.isAttending,
		() => false,
	);
}

/**
 * The custom stickers and emotes the logged in user can send, `null` until `load` fetched them. One fetch
 * shared by every chat of the page, dropped once none of them is mounted. `stickers` and `emotes` are accessors.
 */
export function useOwnCustomImages() {
	const user = useUser();
	ownCustomImagesUsers++;
	onCleanup(() => {
		ownCustomImagesUsers--;
		if (ownCustomImagesUsers === 0) {
			ownCustomImagesRequest = null;
			setOwnCustomImages(null);
		}
	});

	const images = () => {
		const loaded = ownCustomImages();
		return loaded && loaded.userId === user()?.id ? loaded.images : null;
	};

	return {
		stickers: () => images()?.stickers ?? null,
		emotes: () => images()?.emotes ?? null,
		load: () => {
			const userId = user()?.id;
			if (!userId || ownCustomImagesRequest?.userId === userId) return;

			const request = { userId };
			ownCustomImagesRequest = request;
			void chatQueries.ownCustomChatImages().then(
				(loaded) => {
					if (ownCustomImagesRequest !== request) return;

					setOwnCustomImages({ userId, images: loaded });
				},
				(error) => {
					logger.warn("Loading own custom chat images failed", error);
					if (ownCustomImagesRequest === request) {
						ownCustomImagesRequest = null;
					}
				},
			);
		},
	};
}

/**
 * Revalidates the loaders on screen the way a broadcast revalidation does in the React build: the
 * root loader's app shell data is kept fresh by its own events and polling so it is skipped (its
 * `shouldRevalidate`), as are the loaders the revalidation's scope can't have changed. The queries of
 * {@link useLiveQueries} are revalidated with them.
 */
function useRevalidateLoaders() {
	const matches = useMatches();

	return () => {
		const keys = matches()
			.filter((match) => match.id !== "root" && match.data !== undefined)
			// a query's key is its name followed by its arguments, `[` keeps the
			// prefix match from reaching the nested routes' queries
			.map((match) => `${match.id}[`);
		keys.push(
			...liveQueryKeys().filter((key) => !skipsRevalidationInFlight(key)),
		);
		if (keys.length > 0) revalidate(keys);

		return Promise.resolve();
	};
}
