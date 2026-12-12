/**
 * Tells clients about presence changes over their event streams. A user's new status goes to the
 * connections watching them and to the user's own connections, which also hear their choice (for
 * the status picker). Owns the interval sweeping the
 * presence store, so idle and offline transitions are told about too, and hands the store who is live
 * on stream.
 */
import * as EventBus from "~/features/events/core/EventBus.server";
import {
	connectionChannel,
	type ServerEvent,
	userChannel,
} from "~/features/events/events-types";
import * as LiveStreamRepository from "~/features/live-streams/LiveStreamRepository.server";
import { PRESENCE } from "../presence-constants";
import * as PresenceStore from "./PresenceStore.server";
import * as PresenceWatchers from "./PresenceWatchers.server";

declare global {
	var __presenceSweepInterval: ReturnType<typeof setInterval> | undefined;
}

// recreated when the dev server re-evaluates this module, so the interval always runs the latest code
if (globalThis.__presenceSweepInterval) {
	clearInterval(globalThis.__presenceSweepInterval);
}
globalThis.__presenceSweepInterval = setInterval(() => {
	for (const change of PresenceStore.sweep()) {
		publish(change);
	}
}, PRESENCE.SWEEP_INTERVAL_MS);
globalThis.__presenceSweepInterval.unref?.();

/** Reads who is live on stream (as last synced) into the presence store and tells about the statuses that changed by it. */
export async function refreshStreaming() {
	const userIds = await LiveStreamRepository.findStreamingUserIds();

	for (const change of PresenceStore.setStreaming(userIds)) {
		publish(change);
	}
}

/** Sends a change the presence store reported to everyone who needs to hear of it. No-op for `null` (nothing changed). */
export function publish(change: PresenceStore.PresenceChange | null) {
	if (!change) return;

	EventBus.publish(
		PresenceWatchers.connectionsWatching(change.userId).map(connectionChannel),
		{ kind: "presenceChanged", userId: change.userId, status: change.status },
	);

	const ownEvent = ownPresenceEvent(change.userId);
	if (ownEvent) {
		EventBus.publish([userChannel(change.userId)], ownEvent);
	}
}

/** The event telling the user their own status and choice, `null` while they don't have the site open. */
export function ownPresenceEvent(userId: number): ServerEvent | null {
	const own = PresenceStore.ownPresenceOf(userId);
	if (!own) return null;

	return { kind: "presenceChanged", userId, ...own };
}
