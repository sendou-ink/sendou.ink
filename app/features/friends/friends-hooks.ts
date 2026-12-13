import { useLivePresences } from "~/features/presence/presence-hooks";
import type { PresenceStatus } from "~/features/presence/presence-types";

/**
 * The friends put in `order` with their live status, the one the loader saw until the client knows it, so the list
 * reorders as statuses change.
 */
export function useLiveFriendOrder<
	T extends { id: number; presence: PresenceStatus },
>(friends: T[], order: (friends: T[]) => T[]) {
	const statuses = useLivePresences(friends.map((friend) => friend.id));

	return order(
		friends.map((friend) => ({
			...friend,
			presence: statuses.get(friend.id) ?? friend.presence,
		})),
	);
}
