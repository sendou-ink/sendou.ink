import { type Accessor, createMemo } from "solid-js";
import { useLivePresences } from "~/features/presence/presence-hooks";
import type { PresenceStatus } from "~/features/presence/presence-types";

/**
 * The friends `friends()` returns put in `order` with their live status, the one the loader saw until the client
 * knows it, so the list reorders as statuses change. An accessor of fresh objects: render it with
 * `<For keyed={(friend) => friend.id}>`.
 */
export function useLiveFriendOrder<
	T extends { id: number; presence: PresenceStatus },
>(friends: Accessor<T[]>, order: (friends: T[]) => T[]): Accessor<T[]> {
	const statuses = useLivePresences(() => friends().map((friend) => friend.id));

	return createMemo(() =>
		order(
			friends().map((friend) => ({
				...friend,
				presence: statuses().get(friend.id) ?? friend.presence,
			})),
		),
	);
}
