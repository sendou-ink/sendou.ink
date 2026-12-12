/**
 * Rules of a user's site status (presence): what others see, given the status the user picked,
 * whether they have the site open and when they were last active. A user live on stream shows as
 * streaming above all else, site open or not. Free to play never goes idle,
 * Online goes idle after a while without input. There is no appearing offline: what a user does is
 * public anyway (queues, LFG, rosters), so a hidden status would only contradict it. A user whose
 * last connection closed still counts as present for a short grace period, so reloads and
 * reconnects don't flicker.
 */
import { PRESENCE } from "../presence-constants";
import type { PresenceChoice, PresenceStatus } from "../presence-types";

/** What is known about a user's presence at a point in time. Times are in milliseconds. */
export interface PresenceState {
	/** Open event stream connections, one per tab with the site open. */
	connectionCount: number;
	/** When the user last gave input on a visible tab. */
	lastActivityAt: number;
	/** When the user goes offline, set once their last connection closes. `null` while a connection is open. */
	offlineAt: number | null;
	choice: PresenceChoice;
}

/**
 * The status others see for the user at `now`. `site` is their presence on the site, `null` when
 * nothing is known of it (they haven't had the site open lately).
 */
export function effectiveStatus(
	{ site, isStreaming }: { site: PresenceState | null; isStreaming: boolean },
	now: number,
): PresenceStatus {
	if (isStreaming) return "STREAMING";
	if (!site || !isPresent(site, now)) {
		return "OFFLINE";
	}
	if (site.choice === "FREE_TO_PLAY") return "FREE_TO_PLAY";

	return now - site.lastActivityAt >= PRESENCE.IDLE_AFTER_MS
		? "IDLE"
		: "ONLINE";
}

/** Whether the user has the site open at `now`, counting the grace period after their last connection closed. */
export function isPresent(state: PresenceState, now: number): boolean {
	if (state.connectionCount > 0) return true;

	return state.offlineAt !== null && now < state.offlineAt;
}

/** When a user whose last connection closed at `closedAt` goes offline. */
export function offlineAtAfterClose(closedAt: number): number {
	return closedAt + PRESENCE.OFFLINE_GRACE_MS;
}
