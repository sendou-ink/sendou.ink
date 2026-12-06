import * as React from "react";
import { PRESENCE_ACTIVITY_ROUTE } from "~/utils/urls";
import { PRESENCE } from "./presence-constants";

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
