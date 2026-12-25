import { revalidate } from "@solidjs/router";
import * as R from "remeda";
import {
	type Accessor,
	createDeferred,
	createEffect,
	createMemo,
	createSignal,
	onSettled,
} from "solid-js";
import {
	useEventStreamCatchUp,
	useServerEventListener,
} from "~/features/events/events-hooks";
import { useExternalStore } from "~/hooks/useExternalStore";
import { pendingMutations } from "~/hooks/useMutation";
import { useNavigationType } from "~/hooks/useNavigationType";
import { logger } from "~/utils/logger";
import { getSessionId } from "~/utils/session-id";
import { useUser } from "../auth/core/user";
import * as chatQueries from "./api/chat-queries";
import type {
	ClientChatMessage,
	CustomChatImage,
	RevalidateScope,
} from "./chat-types";
import * as Attention from "./core/Attention";
import {
	holdRevalidations,
	liveQueryKeys,
	mayHaveChanged,
	revalidateWithScope,
	scheduleBroadcastRevalidation,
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
 * Has broadcast revalidations refresh the queries of these keys (`queries.x.key`) while the calling component is
 * mounted. They are also refetched when the event stream reconnects, and when a back/forward navigation comes back to them (the router
 * serves those from its cache at any age), as broadcasts sent meanwhile are lost. The broadcasts still have to reach
 * the page: through a topic (`useEventsTopic`) or its chat room.
 */
export function useLiveQueries(keys: string[]) {
	const navigationType = useNavigationType();

	onSettled(() => {
		const { missedKeys, release } = trackLiveQueryKeys(keys);
		if (navigationType() === "POP" && missedKeys.length > 0) {
			revalidate(missedKeys);
		}

		return release;
	});
}

/**
 * Reads a query kept live. A refetch holds nothing on the page back, the data staying as it was until the answer
 * lands, while a navigation changing the `args` waits for theirs.
 *
 * @example
 * const scrim = createLiveData(queries.scrimMatch, () => [props.params.id]);
 */
export function createLiveData<TArgs extends unknown[], TData>(
	load: (...args: TArgs) => Promise<TData>,
	// left out only for a query without any
	...[args]: [] extends TArgs ? [args?: Accessor<TArgs>] : [Accessor<TArgs>]
): Accessor<TData> {
	const currentArgs = createMemo(() => args?.() ?? ([] as unknown[] as TArgs), {
		equals: R.isDeepEqual,
	});
	const current = createMemo(() => {
		const loadedArgs = currentArgs();

		return createDeferred(() => load(...loadedArgs));
	});

	return () => current()();
}

/**
 * Keeps the live queries fresh, once for the whole app. Handles SSE `revalidate` events by scheduling a revalidation,
 * skipping broadcasts this tab caused (its mutation already refreshed them; the user's other tabs and devices do
 * revalidate), and refetches when some may have been missed, e.g. after the event stream reconnects.
 */
export function useServerRevalidationEvents(userId: Accessor<number>) {
	useEventStreamCatchUp({
		enabled: () => true,
		// the catch-up itself is already jittered, so it does not go through the
		// broadcast scheduler on top of that
		onCatchUp: () => revalidateWithScope(revalidateLiveQueries, undefined),
	});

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
		scheduleBroadcastRevalidation(revalidateLiveQueries, event.scope);
	});
}

/** Holds broadcast revalidations while any mutation is in flight. */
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
 * The custom stickers and emotes the logged in user can send, `null` until `load` first fetched them. Shared by
 * every chat of the page, dropped once none of them is mounted. Calling `load` again refreshes them, the old
 * ones staying until the answer. `stickers` and `emotes` are accessors.
 */
export function useOwnCustomImages() {
	const user = useUser();
	onSettled(() => {
		ownCustomImagesUsers++;

		return () => {
			ownCustomImagesUsers--;
			if (ownCustomImagesUsers === 0) {
				setOwnCustomImages(null);
			}
		};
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
			if (!userId) return;

			void chatQueries.ownCustomChatImages().then(
				(loaded) => {
					if (ownCustomImagesUsers === 0) return;

					setOwnCustomImages({ userId, images: loaded });
				},
				(error) => {
					logger.warn("Loading own custom chat images failed", error);
				},
			);
		},
	};
}

/** Revalidates the queries of {@link useLiveQueries} a change of `scope` may have touched. */
function revalidateLiveQueries(scope: RevalidateScope | undefined) {
	const keys = liveQueryKeys().filter((key) => mayHaveChanged(key, scope));
	if (keys.length > 0) revalidate(keys);
}
