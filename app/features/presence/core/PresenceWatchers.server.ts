/**
 * Which users each event stream connection watches the presence of (the users a tab shows), and
 * the reverse: which connections watch a user, so a change of their status reaches only those.
 * Kept apart from the connection's topics, as a page can show far more users than it has topics.
 */

interface PresenceWatchersState {
	userIdsByConnection: Map<string, Set<number>>;
	connectionIdsByUser: Map<number, Set<string>>;
}

declare global {
	var __presenceWatchers: PresenceWatchersState | undefined;
}

// on globalThis so the watched sets survive the dev server re-evaluating this module, like the connections they belong to
globalThis.__presenceWatchers ??= {
	userIdsByConnection: new Map(),
	connectionIdsByUser: new Map(),
};
const { userIdsByConnection, connectionIdsByUser } =
	globalThis.__presenceWatchers;

/** Replaces the users the connection watches wholesale. */
export function replace(connectionId: string, userIds: number[]) {
	remove(connectionId);
	if (userIds.length === 0) return;

	const watched = new Set(userIds);
	userIdsByConnection.set(connectionId, watched);
	for (const userId of watched) {
		const watchers = connectionIdsByUser.get(userId);
		if (watchers) {
			watchers.add(connectionId);
		} else {
			connectionIdsByUser.set(userId, new Set([connectionId]));
		}
	}
}

/** Stops the connection watching anyone, e.g. once it closes. */
export function remove(connectionId: string) {
	const watched = userIdsByConnection.get(connectionId);
	if (!watched) return;

	userIdsByConnection.delete(connectionId);
	for (const userId of watched) {
		const watchers = connectionIdsByUser.get(userId);
		if (!watchers) continue;

		watchers.delete(connectionId);
		if (watchers.size === 0) {
			connectionIdsByUser.delete(userId);
		}
	}
}

/** Ids of the connections watching the user. */
export function connectionsWatching(userId: number): string[] {
	return [...(connectionIdsByUser.get(userId) ?? [])];
}

/**
 * Forgets every watched set.
 * @internal
 */
export function clear() {
	userIdsByConnection.clear();
	connectionIdsByUser.clear();
}
