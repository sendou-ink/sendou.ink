import * as R from "remeda";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	onSettled,
} from "solid-js";
import { toastQueue } from "~/components/elements/Toast";
import { useUser } from "~/features/auth/core/user";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { logger } from "~/utils/logger";
import { PRESENCE_ACTIVITY_ROUTE, PRESENCE_CHOICE_ROUTE } from "~/utils/urls";
import { presenceClient } from "./presence-client";
import { PRESENCE } from "./presence-constants";
import type { PresenceChoice, PresenceStatus } from "./presence-types";

const INPUT_EVENTS = [
	"pointerdown",
	"pointermove",
	"keydown",
	"wheel",
	"touchstart",
	"scroll",
] as const;

const NO_STATUSES: ReadonlyMap<number, PresenceStatus> = new Map();

/**
 * Tells the server the user is active while they give input on a visible tab or come back to it,
 * so their presence doesn't go idle. Throttled, and a plain `fetch` so nothing revalidates.
 */
export function usePresenceActivityPings() {
	onSettled(() => {
		let lastPingAt = 0;

		const ping = () => {
			if (document.visibilityState !== "visible") return;

			const now = Temporal.Now.instant().epochMilliseconds;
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
	});
}

/**
 * Live status of the user `userId()` returns, watched while mounted and `watch()` is on. With `watch()` off the
 * last known status is still returned, just not kept current. An accessor: `undefined` until the server has told
 * it (so on the server and the hydration render too), and always for a logged out viewer, who gets no statuses.
 */
export function usePresence(
	userId: Accessor<number | undefined>,
	options: { watch?: Accessor<boolean> } = {},
): Accessor<PresenceStatus | undefined> {
	const user = useUser();
	const shownUserId = createMemo(() => (user() ? userId() : undefined));
	const watchedUserId = createMemo(() =>
		(options.watch?.() ?? true) ? shownUserId() : undefined,
	);

	createEffect(watchedUserId, (id) => {
		if (id === undefined) return;

		return presenceClient.watch(id);
	});

	const statuses = useExternalStore(
		presenceClient.subscribe,
		() => presenceClient.getSnapshot().statuses,
		() => NO_STATUSES,
	);

	return () => {
		const id = shownUserId();

		return id === undefined ? undefined : statuses().get(id);
	};
}

/**
 * Live statuses of the users `userIds()` returns, all of them watched while mounted (not only those on screen),
 * e.g. to order a list by them. An accessor: a user is missing until the server has told their status, and all
 * are for a logged out viewer.
 */
export function useLivePresences(
	userIds: Accessor<number[]>,
): Accessor<ReadonlyMap<number, PresenceStatus>> {
	const user = useUser();
	const watchedKey = createMemo(() =>
		user() ? R.sort(R.unique(userIds()), (a, b) => a - b).join(",") : "",
	);

	createEffect(watchedKey, (key) => {
		if (!key) return;

		const unwatches = key
			.split(",")
			.map((userId) => presenceClient.watch(Number(userId)));

		return () => {
			for (const unwatch of unwatches) unwatch();
		};
	});

	const statuses = useExternalStore(
		presenceClient.subscribe,
		() => presenceClient.getSnapshot().statuses,
		() => NO_STATUSES,
	);

	return () => (user() ? statuses() : NO_STATUSES);
}

/** The logged in user's own status and choice as the server sees them, `null` until it has told them. An accessor. */
export function useOwnPresence() {
	return useExternalStore(
		presenceClient.subscribe,
		() => presenceClient.getSnapshot().own,
		() => null,
	);
}

/**
 * The user's choice and the status shown on their own dot, both accessors. A picked choice shows at
 * once and is saved with a plain `fetch`, so no query revalidates: the server then tells the change
 * over the events connection, which wins from there on.
 */
export function useOwnPresenceChoice() {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const own = useOwnPresence();
	// reset whenever the server tells something: anything told after the pick already includes it
	const [pendingChoice, setPendingChoice] = createSignal<PresenceChoice | null>(
		() => {
			own();
			return null;
		},
	);
	const [savedChoice, setSavedChoice] = createSignal<PresenceChoice | null>(
		null,
	);

	const choice = (): PresenceChoice =>
		pendingChoice() ??
		own()?.choice ??
		savedChoice() ??
		user()?.presenceChoice ??
		"ONLINE";
	const status = (): PresenceStatus => {
		const told = own();

		return pendingChoice() || !told ? choice() : told.status;
	};

	const pickChoice = (next: PresenceChoice) => {
		setPendingChoice(next);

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
				setPendingChoice(null);
				toastQueue.add({
					message: t("common:presence.choiceFailed"),
					variant: "error",
				});
			});
	};

	return { choice, status, pickChoice };
}
