import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
} from "solid-js";
import { useFetcher } from "~/glue/fetcher";
import { NOTIFICATIONS_MARK_AS_SEEN_ROUTE } from "~/utils/urls";
import { useNotificationsData } from "./NotificationsProvider";

export function useMarkNotificationsAsSeen(unseenIds: Accessor<number[]>) {
	const fetcher = useFetcher();
	const { refresh } = useNotificationsData();
	const submittedIds = new Set<number>();
	let refreshPending = false;

	createEffect(
		() => ({ state: fetcher.state(), ids: unseenIds() }),
		({ state, ids }) => {
			// a submit while one is in flight would abort it; ids arriving mid-flight
			// get submitted when the fetcher returns to idle
			if (state !== "idle") return;

			// the action's notificationsChanged event also triggers a refetch, but only
			// for clients with a live event stream; refetching here keeps the dot
			// clearing promptly for the tab that did the marking either way
			if (refreshPending) {
				refreshPending = false;
				refresh();
			}

			const idsToSubmit = ids.filter((id) => !submittedIds.has(id));
			if (idsToSubmit.length === 0) return;

			for (const id of idsToSubmit) {
				submittedIds.add(id);
			}
			refreshPending = true;

			void fetcher.submit(
				{ notificationIds: idsToSubmit },
				{
					method: "post",
					encType: "application/json",
					action: NOTIFICATIONS_MARK_AS_SEEN_ROUTE,
				},
			);
		},
	);
}

const UNSEEN_DOT_GRACE_MS = 10_000;

/**
 * Whether the bell shows its unseen dot. A notification born during the session only counts once
 * unseen past a short grace period: one about something the user is already headed to (a SendouQ
 * match that just started, redirect a second away) resolves itself right after and the dot would
 * flash for nothing. Ones predating the session show right away — whatever would resolve them
 * already ran before the first fetch.
 */
export function useShowUnseenDot(
	notifications: Accessor<
		Array<{ createdAt: number; seen: number }> | undefined
	>,
): Accessor<boolean> {
	const mountedAt = Date.now();
	const [now, setNow] = createSignal(mountedAt);

	const dotShowTimes = createMemo(
		() =>
			notifications()
				?.filter((notification) => !notification.seen)
				.map((notification) => {
					const createdAtMs = notification.createdAt * 1000;

					return createdAtMs <= mountedAt
						? mountedAt
						: createdAtMs + UNSEEN_DOT_GRACE_MS;
				}) ?? [],
	);

	const showDot = createMemo(() =>
		dotShowTimes().some((showTime) => showTime <= now()),
	);
	const nextShowTime = createMemo(() =>
		!showDot() && dotShowTimes().length > 0
			? Math.min(...dotShowTimes())
			: null,
	);

	createEffect(nextShowTime, (showTime) => {
		if (showTime === null) return;

		const timeout = setTimeout(
			() => setNow(Date.now()),
			Math.max(0, showTime - Date.now()) + 100,
		);
		return () => clearTimeout(timeout);
	});

	return showDot;
}

/**
 * Ids of the notifications to show an unseen dot for, keeping the dot for as
 * long as the list stays open. Opening the list marks its notifications as
 * seen right away so the bell stops claiming there is something new, and this
 * keeps the reader from losing track of which ones those were. Each opening starts
 * over from what is unseen then.
 */
export function useStickyUnseenIds(
	notifications: Accessor<Array<{ id: number; seen: number }>>,
	isOpen: Accessor<boolean>,
): Accessor<Set<number>> {
	let previousIsOpen: boolean | undefined;

	return createMemo((previousUnseenIds: Set<number> | undefined) => {
		const open = isOpen();
		const currentUnseenIds = unseenIdsOf(notifications());

		const opened = previousIsOpen !== undefined && open && !previousIsOpen;
		previousIsOpen = open;
		if (!previousUnseenIds || opened) return new Set(currentUnseenIds);

		const newUnseenIds = new Set(previousUnseenIds);
		for (const id of currentUnseenIds) {
			newUnseenIds.add(id);
		}

		if (newUnseenIds.size === previousUnseenIds.size) return previousUnseenIds;

		return newUnseenIds;
	});
}

function unseenIdsOf(notifications: Array<{ id: number; seen: number }>) {
	return notifications
		.filter((notification) => !notification.seen)
		.map((notification) => notification.id);
}
