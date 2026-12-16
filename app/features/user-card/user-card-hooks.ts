import { type Accessor, createEffect, createMemo } from "solid-js";
import { useUserCardsStore } from "./UserCardsProvider";
import type { UserCardsById } from "./user-card-types";

/**
 * The cards of `userIds` from the tab's `UserCardsProvider`, asked for once the page is on screen (and when the ids
 * change) instead of coming with the page's data, for the page's `UserCardsContext`. A card loaded before shows at
 * once, the others arrive with one call: until then avatars show without a private note's sentiment and a card
 * trigger as plain content, never holding the page.
 */
export function useUserCards(
	userIds: Accessor<number[]>,
): Accessor<UserCardsById> {
	const store = useUserCardsStore();
	// compared as a string: the ids come from data that's refetched as a new array on every update
	const userIdsKey = createMemo(() =>
		[...new Set(userIds())].toSorted((a, b) => a - b).join(","),
	);

	createEffect(userIdsKey, (key) => {
		if (key !== "") store.request(key.split(",").map(Number));
	});

	return () => {
		const cards: UserCardsById = {};
		for (const userId of userIds()) {
			const card = store.card(userId);
			if (card) cards[userId] = card;
		}

		return cards;
	};
}
