// twin-of: NotificationsProvider.tsx@320df0a27a70
import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	useContext,
} from "solid-js";
import {
	useEventStreamCatchUp,
	useEventsConnected,
	useServerEventListener,
} from "~/features/events/events-hooks";
import { useBackgroundResource } from "~/hooks/useBackgroundResource";
import type { SerializeFrom } from "~/utils/remix";
import { NOTIFICATIONS_DATA_ROUTE } from "~/utils/urls";
import { resyncPushSubscription } from "./core/pushSubscription";
import type { loader } from "./routes/api.notifications";

export type NotificationsData = SerializeFrom<typeof loader>["notifications"];

interface NotificationsContextValue {
	/** An accessor, `undefined` until the first fetch lands. */
	notifications: Accessor<NotificationsData | undefined>;
	/** Refetches the notification peek, without touching the page's own loaders. */
	refresh: () => void;
}

const NotificationsContext = createContext<NotificationsContextValue>({
	notifications: () => undefined,
	refresh: () => {},
});

/**
 * Serves the notification peek (bell popover + unseen dot), push-first: an initial fetch after
 * mount (not in any loader, so notifications never delay a page), then a refetch whenever the
 * server publishes over SSE that they changed. Polling and refetch-on-activity are only the
 * fallback while the event stream is down.
 */
export function NotificationsProvider(props: {
	user?: { id: number } | null;
	children: JSX.Element;
}) {
	const { data, refresh } = useBackgroundResource<SerializeFrom<typeof loader>>(
		NOTIFICATIONS_DATA_ROUTE,
	);
	const connected = useEventsConnected();

	const loggedIn = createMemo(() => Boolean(props.user));
	const eventsDown = () => loggedIn() && !connected();

	createEffect(loggedIn, (isLoggedIn) => {
		if (!isLoggedIn) return;

		void refresh();
		void resyncPushSubscription();
	});

	const catchUp = useEventStreamCatchUp({
		enabled: loggedIn,
		onCatchUp: () => void refresh(),
	});

	// the event carries no data on purpose: it only says that the user's
	// notifications changed server-side
	useServerEventListener((event) => {
		if (event.kind === "notificationsChanged") {
			catchUp();
		}
	});

	const notifications = () => data()?.notifications;

	useFallbackRefreshOnPotentialResolution({
		enabled: eventsDown,
		notifications,
		refresh: () => void refresh(),
	});

	return (
		<NotificationsContext
			value={{ notifications, refresh: () => void refresh() }}
		>
			{props.children}
		</NotificationsContext>
	);
}

/** The user's notification peek; `notifications()` is `undefined` until the first fetch lands. */
export function useNotificationsData() {
	return useContext(NotificationsContext);
}

/**
 * Without the event stream nothing pings when the user resolves an unseen notification, so refetch
 * after anything that may have: a navigation (loaders mark seen). Only fires while an unseen
 * notification exists.
 */
function useFallbackRefreshOnPotentialResolution(options: {
	enabled: Accessor<boolean>;
	notifications: Accessor<NotificationsData | undefined>;
	refresh: () => void;
}) {
	const location = useLocation();

	const hasUnseen = () =>
		(options.enabled() &&
			options.notifications()?.some((notification) => !notification.seen)) ??
		false;

	const locationKey = createMemo(() => location.key);
	let previousLocationKey: string | undefined;

	createEffect(
		() => ({ key: locationKey(), unseen: hasUnseen() }),
		({ key, unseen }) => {
			const isFirstRun = previousLocationKey === undefined;
			const navigated = !isFirstRun && previousLocationKey !== key;
			previousLocationKey = key;

			if (navigated && unseen) {
				options.refresh();
			}
		},
	);
}
