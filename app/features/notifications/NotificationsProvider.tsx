import * as React from "react";
import { useFetchers, useLocation, useNavigation } from "react-router";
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

// how long the first fetch waits for the event stream before going ahead without it
const FIRST_FETCH_CONNECT_WAIT_MS = 1_000;

export type NotificationsData = SerializeFrom<typeof loader>["notifications"];

interface NotificationsContextValue {
	notifications?: NotificationsData;
	/** Refetches the notification peek, without touching the page's own loaders. */
	refresh: () => void;
}

const NotificationsContext = React.createContext<NotificationsContextValue>({
	refresh: () => {},
});

/**
 * Serves the notification peek (bell popover + unseen dot), push-first: an initial fetch once the
 * event stream is up (not in any loader, so notifications never delay a page), then a refetch whenever the
 * server publishes over SSE that they changed. Polling and refetch-on-activity are only the
 * fallback while the event stream is down.
 */
export function NotificationsProvider({
	user,
	children,
}: {
	user?: { id: number } | null;
	children: React.ReactNode;
}) {
	const { data, refresh } = useBackgroundResource<SerializeFrom<typeof loader>>(
		NOTIFICATIONS_DATA_ROUTE,
	);
	const connected = useEventsConnected();

	const loggedIn = Boolean(user);
	const eventsDown = loggedIn && !connected;

	React.useEffect(() => {
		if (!loggedIn) return;

		void resyncPushSubscription();
	}, [loggedIn]);

	useFirstFetchAfterConnect({ enabled: loggedIn, connected, refresh });

	const catchUp = useEventStreamCatchUp({
		enabled: loggedIn,
		onCatchUp: refresh,
	});

	// the event carries no data on purpose: it only says that the user's
	// notifications changed server-side
	useServerEventListener((event) => {
		if (event.kind === "notificationsChanged") {
			catchUp();
		}
	});

	const notifications = data?.notifications;

	useFallbackRefreshOnPotentialResolution({
		enabled: eventsDown,
		notifications,
		refresh,
	});

	const value: NotificationsContextValue = {
		notifications,
		refresh,
	};

	return (
		<NotificationsContext.Provider value={value}>
			{children}
		</NotificationsContext.Provider>
	);
}

/** The user's notification peek; `notifications` is `undefined` until the first fetch lands. */
export function useNotificationsData() {
	return React.useContext(NotificationsContext);
}

/**
 * Fetches the notifications for the first time once the event stream is up. A fetch answered before the stream
 * subscribed would miss a notification created in between, its "changed" event published while nothing listened.
 * A stream slow to come up doesn't hold the bell back: the fetch goes ahead and is redone once it connects.
 */
function useFirstFetchAfterConnect({
	enabled,
	connected,
	refresh,
}: {
	enabled: boolean;
	connected: boolean;
	refresh: () => void;
}) {
	const fetchedBeforeConnectRef = React.useRef(false);
	const fetchedAfterConnectRef = React.useRef(false);

	React.useEffect(() => {
		if (!enabled || fetchedAfterConnectRef.current) return;

		if (connected) {
			fetchedAfterConnectRef.current = true;
			refresh();
			return;
		}
		if (fetchedBeforeConnectRef.current) return;

		const timeout = setTimeout(() => {
			fetchedBeforeConnectRef.current = true;
			refresh();
		}, FIRST_FETCH_CONNECT_WAIT_MS);
		return () => clearTimeout(timeout);
	}, [enabled, connected, refresh]);
}

/**
 * Without the event stream nothing pings when the user resolves an unseen notification, so refetch
 * after anything that may have: a navigation (loaders mark seen) or a settled action (actions mark
 * seen). Only fires while an unseen notification exists.
 */
function useFallbackRefreshOnPotentialResolution({
	enabled,
	notifications,
	refresh,
}: {
	enabled: boolean;
	notifications: NotificationsData;
	refresh: () => void;
}) {
	const location = useLocation();
	const navigation = useNavigation();
	const fetchers = useFetchers();

	const hasUnseen =
		(enabled && notifications?.some((notification) => !notification.seen)) ??
		false;

	const submitting =
		navigation.state === "submitting" ||
		fetchers.some((fetcher) => fetcher.state === "submitting");
	const allIdle =
		navigation.state === "idle" &&
		fetchers.every((fetcher) => fetcher.state === "idle");

	const [refreshOnIdle, setRefreshOnIdle] = React.useState(false);
	if (submitting && hasUnseen && !refreshOnIdle) {
		setRefreshOnIdle(true);
	}

	const prevLocationKeyRef = React.useRef(location.key);

	React.useEffect(() => {
		if (prevLocationKeyRef.current !== location.key) {
			prevLocationKeyRef.current = location.key;
			if (hasUnseen) {
				refresh();
			}
			return;
		}

		if (allIdle && refreshOnIdle) {
			setRefreshOnIdle(false);
			refresh();
		}
	}, [location.key, allIdle, hasUnseen, refresh, refreshOnIdle]);
}
