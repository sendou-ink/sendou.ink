import * as React from "react";
import { useUser } from "~/features/auth/core/user";
import { PRESENCE_ACTIVITY_ROUTE } from "~/utils/urls";
import { presenceClient } from "./presence-client";
import { PRESENCE } from "./presence-constants";
import type { PresenceStatus } from "./presence-types";

const INPUT_EVENTS = [
	"pointerdown",
	"pointermove",
	"keydown",
	"wheel",
	"touchstart",
	"scroll",
] as const;

/**
 * Tells the server the user is active while they give input on a visible tab or come back to it,
 * so their presence doesn't go idle. Throttled, and a plain `fetch` so nothing revalidates.
 */
export function usePresenceActivityPings() {
	React.useEffect(() => {
		let lastPingAt = 0;

		const ping = () => {
			if (document.visibilityState !== "visible") return;

			const now = Date.now();
			if (now - lastPingAt < PRESENCE.ACTIVITY_PING_THROTTLE_MS) return;
			lastPingAt = now;

			fetch(PRESENCE_ACTIVITY_ROUTE, { method: "POST" }).catch(() => {});
		};

		ping();
		// capture to also catch scrolls of inner elements, which don't bubble
		for (const type of INPUT_EVENTS) {
			window.addEventListener(type, ping, { capture: true, passive: true });
		}
		document.addEventListener("visibilitychange", ping);

		return () => {
			for (const type of INPUT_EVENTS) {
				window.removeEventListener(type, ping, { capture: true });
			}
			document.removeEventListener("visibilitychange", ping);
		};
	}, []);
}

/**
 * Live status of the user, watched while mounted. `undefined` until the server has told it, and
 * always for a logged out viewer, who gets no statuses.
 */
export function usePresence(
	userId: number | undefined,
): PresenceStatus | undefined {
	const isLoggedIn = Boolean(useUser());
	const watchedUserId = isLoggedIn ? userId : undefined;

	React.useEffect(() => {
		if (watchedUserId === undefined) return;

		return presenceClient.watch(watchedUserId);
	}, [watchedUserId]);

	return React.useSyncExternalStore(
		presenceClient.subscribe,
		() =>
			watchedUserId === undefined
				? undefined
				: presenceClient.getSnapshot().statuses.get(watchedUserId),
		() => undefined,
	);
}

/** The logged in user's own status and choice as the server sees them, `null` until it has told them. */
export function useOwnPresence() {
	return React.useSyncExternalStore(
		presenceClient.subscribe,
		() => presenceClient.getSnapshot().own,
		() => null,
	);
}
