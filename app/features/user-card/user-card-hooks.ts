import { type Accessor, createEffect, createMemo } from "solid-js";
import {
	type FriendCodesByUserId,
	useUserCardsStore,
} from "./UserCardsProvider";

/**
 * Asks the tab's `UserCardsProvider` for the cards of `userIds` once the page is on screen (and when the ids change),
 * instead of them coming with the page's data. A card loaded before shows at once, the others arrive with one call:
 * until then avatars show without a private note's sentiment and a card trigger as plain content, never holding the page.
 */
export function useUserCards(userIds: Accessor<number[]>) {
	const store = useUserCardsStore();
	// compared as a string: the ids come from data that's refetched as a new array on every update
	const userIdsKey = createMemo(() =>
		[...new Set(userIds())].toSorted((a, b) => a - b).join(","),
	);

	createEffect(userIdsKey, (key) => {
		if (key !== "") store.request(key.split(",").map(Number));
	});
}

/**
 * While the page is open, adds the friend codes its data has for the viewer to the cards of the tab's
 * `UserCardsProvider`, which come without them. The chat's cards are from there, as it is outside the page.
 */
export function useUserCardFriendCodes(
	friendCodes: Accessor<FriendCodesByUserId>,
) {
	const store = useUserCardsStore();

	createEffect(friendCodes, (codes) => {
		store.setFriendCodes(codes);

		return () => store.setFriendCodes({});
	});
}
