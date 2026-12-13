import {
	type EventsClient,
	eventsClient,
} from "~/features/events/events-client";
import { logger } from "~/utils/logger";
import { PRESENCE } from "./presence-constants";
import type { PresenceChoice, PresenceStatus } from "./presence-types";

const ssePresenceUrl = (connectionId: string) =>
	`/sse/${connectionId}/presence`;

interface OwnPresence {
	status: PresenceStatus;
	choice: PresenceChoice;
}

interface PresenceSnapshot {
	/**
	 * Last known statuses of the users watched on this connection, missing until the server has told
	 * them. Kept after a user is unwatched (no longer updated) so watching them again shows no gap.
	 */
	statuses: ReadonlyMap<number, PresenceStatus>;
	/** The logged in user's own status and choice, `null` until the server has told them. */
	own: OwnPresence | null;
}

interface PresenceClientDeps {
	events: Pick<
		EventsClient,
		| "addEventListener"
		| "subscribeToReadyState"
		| "getReadyState"
		| "getConnectionId"
	>;
	replaceWatched: (
		connectionId: string,
		userIds: number[],
	) => Promise<{
		status: number;
		statuses?: Partial<Record<number, PresenceStatus>>;
	}>;
}

export interface PresenceClient {
	/** Adds the user to the watched set (reference counted, replayed on every reconnect). Returns an unwatch function. */
	watch: (userId: number) => () => void;
	getSnapshot: () => PresenceSnapshot;
	/** Subscribes to snapshot changes, for `useSyncExternalStore`. Returns an unsubscribe function. */
	subscribe: (listener: () => void) => () => void;
}

const EMPTY_SNAPSHOT: PresenceSnapshot = { statuses: new Map(), own: null };

/**
 * Live statuses of the users the page shows. Components watch the users they show; the watched set
 * is sent to the server over the events connection, coalesced into one PUT per tick, and its
 * response seeds the statuses that `presenceChanged` events then keep current.
 * @internal
 */
export function createPresenceClient(deps: PresenceClientDeps): PresenceClient {
	const watcherCounts = new Map<number, number>();
	const listeners = new Set<() => void>();
	// users told about by an event while a PUT was in flight, whose status in its response may be older
	const changedDuringSync = new Set<number>();

	let snapshot = EMPTY_SNAPSHOT;
	let syncedKey: string | null = null;
	let syncing = false;

	const setSnapshot = (next: PresenceSnapshot) => {
		snapshot = next;
		for (const listener of listeners) {
			listener();
		}
	};

	const desiredUserIds = () =>
		[...watcherCounts.keys()]
			.slice(0, PRESENCE.MAX_WATCHED_USERS)
			.sort((a, b) => a - b);

	const sync = async () => {
		if (syncing) return;
		syncing = true;
		try {
			while (true) {
				// wait a microtask so same-tick watch changes coalesce into one PUT
				await Promise.resolve();
				const connectionId = deps.events.getConnectionId();
				if (!connectionId) break;

				const userIds = desiredUserIds();
				const key = `${connectionId} ${userIds.join(",")}`;
				if (key === syncedKey) break;
				if (
					userIds.length === 0 &&
					!syncedKey?.startsWith(`${connectionId} `)
				) {
					// a fresh connection watches no one server-side, nothing to replace
					syncedKey = key;
					seed(userIds, {});
					break;
				}

				changedDuringSync.clear();
				const response = await deps
					.replaceWatched(connectionId, userIds)
					.catch((error) => {
						logger.error("Replacing watched presence failed", error);
						return null;
					});
				// the connection was replaced mid-PUT, the next round syncs the new one
				if (connectionId !== deps.events.getConnectionId()) continue;
				if (!response) break;
				// 404 = the server lost the connection, the reconnect replays the set
				if (response.status !== 200) {
					if (response.status !== 404) {
						logger.error(
							`Replacing watched presence failed (${response.status})`,
						);
					}
					break;
				}

				syncedKey = key;
				seed(userIds, response.statuses ?? {});
			}
		} finally {
			syncing = false;
		}
	};

	const seed = (
		userIds: number[],
		statuses: Partial<Record<number, PresenceStatus>>,
	) => {
		const next = new Map(snapshot.statuses);
		for (const userId of userIds) {
			if (changedDuringSync.has(userId)) continue;
			next.set(userId, statuses[userId] ?? "OFFLINE");
		}

		setSnapshot({ ...snapshot, statuses: next });
	};

	deps.events.subscribeToReadyState(() => {
		if (deps.events.getReadyState() === "CLOSED") {
			syncedKey = null;
			setSnapshot(EMPTY_SNAPSHOT);
			return;
		}

		void sync();
	});

	deps.events.addEventListener((event) => {
		if (event.kind !== "presenceChanged") return;

		let { statuses, own } = snapshot;
		if (
			watcherCounts.has(event.userId) &&
			statuses.get(event.userId) !== event.status
		) {
			statuses = new Map(statuses).set(event.userId, event.status);
			changedDuringSync.add(event.userId);
		}
		if (event.choice) {
			own = { status: event.status, choice: event.choice };
		}

		if (statuses !== snapshot.statuses || own !== snapshot.own) {
			setSnapshot({ statuses, own });
		}
	});

	return {
		watch: (userId) => {
			const count = watcherCounts.get(userId) ?? 0;
			watcherCounts.set(userId, count + 1);
			if (count === 0) void sync();

			let unwatched = false;
			return () => {
				if (unwatched) return;
				unwatched = true;

				const remaining = (watcherCounts.get(userId) ?? 0) - 1;
				if (remaining > 0) {
					watcherCounts.set(userId, remaining);
					return;
				}
				watcherCounts.delete(userId);
				void sync();
			};
		},
		getSnapshot: () => snapshot,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}

export const presenceClient = createPresenceClient({
	events: eventsClient,
	replaceWatched: async (connectionId, userIds) => {
		const response = await fetch(ssePresenceUrl(connectionId), {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ userIds }),
		});
		if (!response.ok) return { status: response.status };

		const { statuses } = await response.json();
		return { status: response.status, statuses };
	},
});
