import { isServer, type JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	createContext,
	createEffect,
	createMemo,
	createSignal,
	createStore,
	reconcile,
	useContext,
} from "solid-js";
import { useUser } from "~/features/auth/core/user";
import { logger } from "~/utils/logger";
import { userCards } from "./api/user-card-queries";
import { MAX_USER_CARDS_PER_CALL } from "./user-card-constants";
import type { UserCardData } from "./user-card-types";

const MAX_CARDS = 1000;
const FRESH_MS = 5 * 60 * 1000;

interface UserCardsStore {
	/** The user's card once loaded, `undefined` before (and for an unknown user). */
	card: (userId: number) => UserCardData | undefined;
	/** Whether the user's card is being fetched. */
	isLoading: (userId: number) => boolean;
	/**
	 * Fetches the cards of `userIds` this tab hasn't loaded in the last {@link FRESH_MS}, in one call with the
	 * others asked for in the same tick. Does nothing on the server, the cards are loaded once the page is on screen.
	 */
	request: (userIds: number[]) => void;
	/** Fetches the user's card again if this tab has loaded it, e.g. after the viewer changed their private note or edited their own card. */
	refresh: (userId: number) => void;
	/** See `useUserCardFriendCodes`. */
	setFriendCodes: (friendCodes: FriendCodesByUserId) => void;
}

export type FriendCodesByUserId = Partial<
	Record<number, { friendCode?: string | null }>
>;

const UserCardsStoreContext = createContext<UserCardsStore>({
	card: () => undefined,
	isLoading: () => false,
	request: () => {},
	refresh: () => {},
	setFriendCodes: () => {},
});

/**
 * Holds the user cards loaded in this tab, shared by every page and the chat, so a card loaded once shows at once
 * wherever the user appears next. A card is kept until the tab is reloaded (the oldest dropped past
 * {@link MAX_CARDS}) and shown meanwhile when it is fetched again: asked for past {@link FRESH_MS}, or after the
 * viewer changed it or their private note. Cleared when the viewer changes, the private notes in the cards being theirs.
 */
export function UserCardsProvider(props: { children: JSX.Element }) {
	const user = useUser();
	const [state, setState] = createStore<{
		cards: Record<number, UserCardData>;
		loading: Record<number, true>;
	}>({ cards: {}, loading: {} });
	const [friendCodes, setFriendCodes] = createSignal<FriendCodesByUserId>({});
	// plain, read when deciding what to fetch (in handlers and effects), never rendered
	const loadedAt = new Map<number, number>();
	const inFlight = new Set<number>();
	let queued = new Set<number>();
	let viewerGeneration = 0;

	const flush = async () => {
		const userIds = [...queued];
		queued = new Set();
		const generation = viewerGeneration;

		for (const userId of userIds) inFlight.add(userId);
		setState((draft) => {
			for (const userId of userIds) draft.loading[userId] = true;
		});

		for (const chunk of R.chunk(userIds, MAX_USER_CARDS_PER_CALL)) {
			try {
				const loaded = await userCards(chunk);
				for (const userId of chunk) inFlight.delete(userId);
				if (generation !== viewerGeneration) return;

				const now = Date.now();
				setState((draft) => {
					for (const userId of chunk) {
						delete draft.loading[userId];
						const card = loaded[userId];
						if (!card) continue;

						loadedAt.set(userId, now);
						if (draft.cards[userId]) {
							reconcile(card, "id")(draft.cards[userId]);
						} else {
							draft.cards[userId] = card;
						}
					}
					dropOldest(draft.cards);
				});
			} catch (error) {
				logger.warn("Loading user cards failed", error);
				for (const userId of chunk) inFlight.delete(userId);
				setState((draft) => {
					for (const userId of chunk) delete draft.loading[userId];
				});
			}
		}
	};

	const dropOldest = (cards: Record<number, UserCardData>) => {
		if (loadedAt.size <= MAX_CARDS) return;

		const oldestFirst = [...loadedAt].toSorted((a, b) => a[1] - b[1]);
		for (const [userId] of oldestFirst.slice(0, loadedAt.size - MAX_CARDS)) {
			loadedAt.delete(userId);
			delete cards[userId];
		}
	};

	const isFresh = (userId: number) =>
		Date.now() - (loadedAt.get(userId) ?? 0) < FRESH_MS;

	const queue = (userIds: number[], { force }: { force: boolean }) => {
		if (isServer) return;

		const wasEmpty = queued.size === 0;
		for (const userId of userIds) {
			if (!force && (isFresh(userId) || inFlight.has(userId))) continue;

			queued.add(userId);
		}
		if (wasEmpty && queued.size > 0) queueMicrotask(() => void flush());
	};

	// a memo, as effects never compare: the viewer's other data changes too
	const viewerId = createMemo(() => user()?.id);
	createEffect(viewerId, (_viewerId, previousViewerId) => {
		// the viewer reads as logged out for a moment as the page starts in the browser, and a login loads a new page
		if (previousViewerId === undefined) return;

		viewerGeneration++;
		loadedAt.clear();
		inFlight.clear();
		setState(() => ({ cards: {}, loading: {} }));
	});

	const store: UserCardsStore = {
		card: (userId) => {
			const card = state.cards[userId];
			const friendCode = friendCodes()[userId]?.friendCode;

			return card && friendCode ? { ...card, friendCode } : card;
		},
		isLoading: (userId) => Boolean(state.loading[userId]),
		request: (userIds) => queue(userIds, { force: false }),
		refresh: (userId) => {
			if (loadedAt.has(userId)) queue([userId], { force: true });
		},
		setFriendCodes: (codes) => void setFriendCodes(codes),
	};

	return (
		<UserCardsStoreContext value={store}>
			{props.children}
		</UserCardsStoreContext>
	);
}

/** The tab's user cards, see {@link UserCardsProvider}. */
export function useUserCardsStore() {
	return useContext(UserCardsStoreContext);
}
