import * as React from "react";
import {
	useFetcher,
	useFetchers,
	useNavigation,
	useRevalidator,
} from "react-router";
import * as R from "remeda";
import {
	useEventStreamCatchUp,
	useEventsTopic,
	useServerEventListener,
} from "~/features/events/events-hooks";
import { useLatestRef } from "~/hooks/useLatestRef";
import { getSessionId } from "~/utils/session-id";
import { useUser } from "../auth/core/user";
import type { ClientChatMessage, CustomChatImage } from "./chat-types";
import { CHAT_CUSTOM_IMAGES_API_URL } from "./chat-urls";
import * as Attention from "./core/Attention";
import {
	holdRevalidations,
	revalidateWithScope,
	scheduleBroadcastRevalidation,
} from "./revalidation-scope";

// increasing this = scrolling happens even when scrolled more upwards
const THRESHOLD = 100;
// how long after wheel/touch/keyboard input a scroll event still counts as user-initiated
const USER_SCROLL_INTENT_MS = 150;
// room left above the message the view is held at (the first unread, a jumped-to one)
const ANCHOR_MARGIN = 8;

export function useChatAutoScroll(
	messages: ClientChatMessage[],
	ref: React.RefObject<HTMLElement | null>,
	{
		firstUnreadMessageId = null,
		firstUnreadOffset = () => null,
	}: {
		firstUnreadMessageId?: number | null;
		firstUnreadOffset?: () => number | null;
	} = {},
) {
	const user = useUser();
	/** The first message that arrived while the user was scrolled up, `null` once they reach the end. */
	const [firstUnseenMessageId, setFirstUnseenMessageId] = React.useState<
		number | null
	>(null);
	const pinnedToBottomRef = React.useRef(true);
	/** Where the view is held (the first unread, a jumped-to message) until the user scrolls, while the virtualizer measures the rows above it. */
	const anchorOffsetRef = React.useRef<(() => number | null) | null>(null);
	const firstUnreadOffsetRef = useLatestRef(firstUnreadOffset);
	const lastUserScrollIntentRef = React.useRef(Number.NEGATIVE_INFINITY);
	const isPointerDownRef = React.useRef(false);
	const lastStableScrollTopRef = React.useRef(0);

	const scrollToBottom = React.useCallback(() => {
		const messagesContainer = ref.current;
		if (!messagesContainer) return;

		pinnedToBottomRef.current = true;
		anchorOffsetRef.current = null;
		messagesContainer.scrollTop = messagesContainer.scrollHeight;
		setFirstUnseenMessageId(null);
	}, [ref]);

	const scrollToAnchor = React.useCallback(() => {
		const messagesContainer = ref.current;
		const offset = anchorOffsetRef.current?.() ?? null;
		if (!messagesContainer || offset === null) return;

		const bottom =
			messagesContainer.scrollHeight - messagesContainer.clientHeight;
		const top = R.clamp(offset - ANCHOR_MARGIN, { min: 0, max: bottom });

		pinnedToBottomRef.current = top >= bottom;
		messagesContainer.scrollTop = top;
	}, [ref]);

	React.useEffect(() => {
		const messagesContainer = ref.current!;

		function markUserScrollIntent() {
			lastUserScrollIntentRef.current = performance.now();
		}
		function handlePointerDown() {
			isPointerDownRef.current = true;
		}
		function handlePointerUp() {
			isPointerDownRef.current = false;
		}

		function handleScroll() {
			const isUserScroll =
				isPointerDownRef.current ||
				performance.now() - lastUserScrollIntentRef.current <
					USER_SCROLL_INTENT_MS;
			const isScrolledToBottom =
				messagesContainer.scrollTop + messagesContainer.clientHeight >=
				messagesContainer.scrollHeight - THRESHOLD;

			// a virtualizer relayout can reset the scroll position to the top
			// whenever the message collection changes; undo those resets so
			// they neither unpin the auto scroll nor yank the user out of the
			// history they were reading
			if (isUserScroll) {
				anchorOffsetRef.current = null;
			} else {
				if (anchorOffsetRef.current) {
					scrollToAnchor();
					return;
				}
				if (pinnedToBottomRef.current && !isScrolledToBottom) {
					messagesContainer.scrollTop = messagesContainer.scrollHeight;
					return;
				}
				if (
					!pinnedToBottomRef.current &&
					messagesContainer.scrollTop === 0 &&
					lastStableScrollTopRef.current > 0
				) {
					messagesContainer.scrollTop = lastStableScrollTopRef.current;
					return;
				}
			}

			pinnedToBottomRef.current = isScrolledToBottom;
			lastStableScrollTopRef.current = messagesContainer.scrollTop;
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
	}, [ref, scrollToAnchor]);

	const hasMessages = messages.length > 0;

	// the virtualizer resizes the content asynchronously as it measures rows, and the log
	// itself shrinks when a mobile keyboard opens, both without scroll events, so keep the
	// view glued to where it is pinned
	React.useEffect(() => {
		if (!hasMessages) return;

		const messagesContainer = ref.current!;
		const scrollContent = messagesContainer.firstElementChild;
		if (!scrollContent) return;

		const observer = new ResizeObserver(() => {
			if (anchorOffsetRef.current) {
				scrollToAnchor();
			} else if (pinnedToBottomRef.current) {
				messagesContainer.scrollTop = messagesContainer.scrollHeight;
			}
		});
		observer.observe(scrollContent);
		observer.observe(messagesContainer);

		return () => observer.disconnect();
	}, [ref, hasMessages, scrollToAnchor]);

	const latestMessage = messages.at(-1);
	const latestMessagePublicId = latestMessage?.publicId;
	const latestMessageId = latestMessage?.id;
	const latestMessageIsOwn =
		user !== undefined && latestMessage?.authorUserId === user.id;

	React.useEffect(() => {
		if (!latestMessagePublicId) return;

		const messagesContainer = ref.current;
		const everyMessageFits =
			messagesContainer !== null &&
			messagesContainer.scrollHeight <= messagesContainer.clientHeight;

		if (latestMessageIsOwn || pinnedToBottomRef.current || everyMessageFits) {
			scrollToBottom();
		} else if (latestMessageId !== undefined) {
			setFirstUnseenMessageId((previous) => previous ?? latestMessageId);
		}
	}, [
		ref,
		latestMessagePublicId,
		latestMessageId,
		latestMessageIsOwn,
		scrollToBottom,
	]);

	const firstUnreadAnchor = React.useCallback(
		() => firstUnreadOffsetRef.current(),
		[firstUnreadOffsetRef],
	);
	React.useEffect(() => {
		if (firstUnreadMessageId === null) {
			if (anchorOffsetRef.current === firstUnreadAnchor) {
				anchorOffsetRef.current = null;
			}
			return;
		}

		anchorOffsetRef.current = firstUnreadAnchor;
		scrollToAnchor();
	}, [firstUnreadMessageId, firstUnreadAnchor, scrollToAnchor]);

	const scrollToOffset = React.useCallback(
		(getOffset: () => number | null) => {
			anchorOffsetRef.current = getOffset;
			scrollToAnchor();
		},
		[scrollToAnchor],
	);

	/** Keeps the row starting at `rowStart()` where it is on screen while the rows above it change height. */
	const holdRowInView = (rowStart: () => number | null) => {
		const messagesContainer = ref.current;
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
export function useTopicRevalidation(topic: string, connected = true) {
	useLiveRevalidation(connected);
	useEventsTopic(topic, connected);
}

export function useLiveRevalidation(enabled = true) {
	const user = useUser();
	const { revalidate } = useRevalidator();

	useEventStreamCatchUp({
		// a logged out visitor has no event stream to miss broadcasts from in the first
		// place, and revalidating for them would only add load
		enabled: enabled && user !== undefined,
		// the catch-up itself is already jittered, so it does not go through the
		// broadcast scheduler on top of that
		onCatchUp: () => revalidateWithScope(revalidate, undefined),
	});
}

/** Handles SSE `revalidate` events: schedules a loader revalidation, skipping broadcasts this tab caused (its submission already reran the loaders). The user's other tabs and devices do revalidate. */
export function useServerRevalidationEvents(userId: number) {
	const { revalidate } = useRevalidator();

	useServerEventListener((event) => {
		if (event.kind !== "revalidate") return;

		if (
			event.authorUserId === userId &&
			event.authorSessionId === getSessionId()
		) {
			return;
		}

		// jittered so a broadcast fanning out to a whole room does not make
		// every subscribed client refetch in the same instant
		scheduleBroadcastRevalidation(revalidate, event.scope);
	});
}

/** Whether the user is paying attention to this tab right now, `false` on the server. */
export function useIsAttending() {
	return React.useSyncExternalStore(
		Attention.tracker.subscribe,
		Attention.tracker.isAttending,
		() => false,
	);
}

/** Holds broadcast revalidations while any form submission is in flight, also covering those not going through `holdRevalidationsDuring` (e.g. a plain `<fetcher.Form>`). */
export function useHoldRevalidationsDuringSubmissions() {
	const navigation = useNavigation();
	const fetchers = useFetchers();

	const isSubmitting =
		isMutationMethod(navigation.formMethod) ||
		fetchers.some((fetcher) => isMutationMethod(fetcher.formMethod));

	React.useEffect(() => {
		if (!isSubmitting) return;

		return holdRevalidations();
	}, [isSubmitting]);
}

function isMutationMethod(formMethod: string | undefined) {
	return formMethod !== undefined && formMethod.toUpperCase() !== "GET";
}

/**
 * The custom stickers and emotes the logged in user can send, `null` until `load` fetched them. One fetch
 * shared by every chat of the page, refreshed after actions like a loader (an upload in the settings).
 */
export function useOwnCustomImages() {
	const fetcher = useFetcher<{
		stickers: CustomChatImage[];
		emotes: CustomChatImage[];
	}>({
		key: "chat-own-custom-images",
	});

	return {
		stickers: fetcher.data?.stickers ?? null,
		emotes: fetcher.data?.emotes ?? null,
		load: () => {
			if (fetcher.data || fetcher.state !== "idle") return;

			fetcher.load(CHAT_CUSTOM_IMAGES_API_URL);
		},
	};
}
