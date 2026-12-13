import * as React from "react";
import { useTranslation } from "react-i18next";
import * as R from "remeda";
import { toastQueue } from "~/components/elements/Toast";
import { useUser } from "~/features/auth/core/user";
import { logger } from "~/utils/logger";
import { PRESENCE_ACTIVITY_ROUTE, PRESENCE_CHOICE_ROUTE } from "~/utils/urls";
import { presenceClient } from "./presence-client";
import { PRESENCE } from "./presence-constants";
import type { PresenceChoice, PresenceStatus } from "./presence-types";

const NO_STATUSES: ReadonlyMap<number, PresenceStatus> = new Map();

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
 * Live status of the user, watched while mounted and `watch` is on. With `watch` off the last known
 * status is still returned, just not kept current. `undefined` until the server has told it, and
 * always for a logged out viewer, who gets no statuses.
 */
export function usePresence(
	userId: number | undefined,
	{ watch = true }: { watch?: boolean } = {},
): PresenceStatus | undefined {
	const isLoggedIn = Boolean(useUser());
	const shownUserId = isLoggedIn ? userId : undefined;
	const watchedUserId = watch ? shownUserId : undefined;

	React.useEffect(() => {
		if (watchedUserId === undefined) return;

		return presenceClient.watch(watchedUserId);
	}, [watchedUserId]);

	return React.useSyncExternalStore(
		presenceClient.subscribe,
		() =>
			shownUserId === undefined
				? undefined
				: presenceClient.getSnapshot().statuses.get(shownUserId),
		() => undefined,
	);
}

/**
 * Live statuses of the users, all of them watched while mounted (not only those on screen), e.g. to order a list by
 * them. A user is missing until the server has told their status, and all are for a logged out viewer.
 */
export function useLivePresences(
	userIds: number[],
): ReadonlyMap<number, PresenceStatus> {
	const isLoggedIn = Boolean(useUser());
	const watchedKey = isLoggedIn
		? R.sort(R.unique(userIds), (a, b) => a - b).join(",")
		: "";

	React.useEffect(() => {
		if (!watchedKey) return;

		const unwatches = watchedKey
			.split(",")
			.map((userId) => presenceClient.watch(Number(userId)));

		return () => {
			for (const unwatch of unwatches) unwatch();
		};
	}, [watchedKey]);

	const statuses = React.useSyncExternalStore(
		presenceClient.subscribe,
		() => presenceClient.getSnapshot().statuses,
		() => NO_STATUSES,
	);

	return isLoggedIn ? statuses : NO_STATUSES;
}

/** The logged in user's own status and choice as the server sees them, `null` until it has told them. */
export function useOwnPresence() {
	return React.useSyncExternalStore(
		presenceClient.subscribe,
		() => presenceClient.getSnapshot().own,
		() => null,
	);
}

/**
 * The user's choice and the status shown on their own dot. A picked choice shows at once and is
 * saved with a plain `fetch`, so no loader revalidates: the server then tells the change over the
 * events connection, which wins from there on.
 */
export function useOwnPresenceChoice() {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const own = useOwnPresence();
	const [pending, setPending] = React.useState<{
		choice: PresenceChoice;
		ownAtPick: typeof own;
	} | null>(null);
	const [savedChoice, setSavedChoice] = React.useState<PresenceChoice | null>(
		null,
	);

	// anything the server told after the pick already includes it
	if (pending && own !== pending.ownAtPick) {
		setPending(null);
	}

	const choice =
		pending?.choice ??
		own?.choice ??
		savedChoice ??
		user?.presenceChoice ??
		"ONLINE";
	const status = pending || !own ? choice : own.status;

	const pickChoice = (next: PresenceChoice) => {
		setPending({ choice: next, ownAtPick: own });

		fetch(PRESENCE_CHOICE_ROUTE, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ choice: next }),
		})
			.then((response) => {
				if (!response.ok) throw new Error(`status ${response.status}`);
				setSavedChoice(next);
			})
			.catch((error) => {
				logger.error("Changing presence choice failed", error);
				setPending(null);
				toastQueue.add({
					message: t("common:presence.choiceFailed"),
					variant: "error",
				});
			});
	};

	return { choice, status, pickChoice };
}
