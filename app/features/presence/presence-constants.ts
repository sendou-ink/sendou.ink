import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import type { PresenceChoice } from "./presence-types";

export const PRESENCE = {
	/** How long without input before an Online user shows as idle. */
	IDLE_AFTER_MS: 10 * 60 * 1000,
	/** How long a user still shows as present after their last connection closed, so reloads and reconnects don't flicker. */
	OFFLINE_GRACE_MS: IS_E2E_TEST_RUN ? 2000 : 30 * 1000,
	/** How often idle and offline transitions are checked for. */
	SWEEP_INTERVAL_MS: IS_E2E_TEST_RUN ? 500 : 10 * 1000,
	/** Least time between two activity pings of one tab. */
	ACTIVITY_PING_THROTTLE_MS: 60 * 1000,
	/** Most users one connection can watch the presence of. */
	MAX_WATCHED_USERS: 500,
} as const;

/** The choices a user can pick from, in the order the picker lists them. */
export const PRESENCE_CHOICES = [
	"FREE_TO_PLAY",
	"ONLINE",
] as const satisfies ReadonlyArray<PresenceChoice>;
