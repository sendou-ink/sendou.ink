import { isServer } from "@solidjs/web";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	isHydrating,
	onSettled,
} from "solid-js";
import {
	type EventsReadyState,
	eventsClient,
} from "~/features/events/events-client";
import type { ServerEvent } from "~/features/events/events-types";

// how long the page must have been away for coming back to it to be worth a catch-up
const CATCH_UP_AWAY_MS = 20 * 1000;
// foreground heartbeat; an absence is measured by the gap in these ticks, so this bounds how much of one goes unnoticed
const FOREGROUND_TICK_MS = 5 * 1000;
// how often to catch up while the event stream is down and nothing can arrive over it
const EVENTS_DOWN_CATCH_UP_MS = 2 * 60 * 1000;
// spreads out the catch-ups of the many clients that reconnect at once after a deploy
const CATCH_UP_MAX_JITTER_MS = 3_000;
// a first connect slower than this was not part of page load, so what was published in between must be caught up on
const LATE_FIRST_CONNECT_MS = 2_000;

/** Keeps the shared SSE connection open while mounted and enabled. */
export function useEventsConnection(enabled: Accessor<boolean>) {
	createEffect(createMemo(enabled), (isEnabled) => {
		if (!isEnabled) return;

		eventsClient.connect();
		return () => eventsClient.disconnect();
	});
}

/** Connection state of the shared SSE connection. */
export function useEventsReadyState(): Accessor<EventsReadyState> {
	const [readyState, setReadyState] = createSignal<EventsReadyState>(
		isServer || isHydrating() ? "CLOSED" : eventsClient.getReadyState(),
	);

	onSettled(() => {
		const sync = () => setReadyState(eventsClient.getReadyState());
		sync();

		return eventsClient.subscribeToReadyState(sync);
	});

	return readyState;
}

/** Whether the shared SSE connection is up; unlike the ready state, the CLOSED to CONNECTING flip doesn't notify. */
export function useEventsConnected(): Accessor<boolean> {
	const readyState = useEventsReadyState();

	return createMemo(() => readyState() === "CONNECTED");
}

/** Calls `listener` for every server event received over the shared SSE connection. */
export function useServerEventListener(listener: (event: ServerEvent) => void) {
	onSettled(() => eventsClient.addEventListener(listener));
}

/** Subscribes the shared SSE connection to the topic while mounted and enabled. */
export function useEventsTopic(
	topic: Accessor<string>,
	enabled: Accessor<boolean> = () => true,
) {
	const subscribed = createMemo(() => (enabled() ? topic() : null));
	createEffect(subscribed, (subscribedTopic) => {
		if (subscribedTopic === null) return;

		return eventsClient.subscribeTopic(subscribedTopic);
	});
}

/**
 * Calls `onCatchUp` whenever events may have been missed: the stream came back up, the page
 * returned after being away long enough, or the stream is down. Returns the trigger for callers
 * with reasons of their own. Catch-ups are jittered so clients reconnecting together after a
 * deploy don't refetch at once; one triggered while another is scheduled is absorbed into it.
 */
export function useEventStreamCatchUp(options: {
	enabled: Accessor<boolean>;
	onCatchUp: () => void;
	/** When the data the caller holds was current (client clock), for data that predates listening: a first connect landing long after it catches up. Defaults to when listening started. */
	heldSince?: number;
}) {
	const connected = useEventsConnected();
	const enabled = createMemo(options.enabled);
	let scheduled: ReturnType<typeof setTimeout> | null = null;

	const catchUp = () => {
		if (scheduled !== null) return;

		scheduled = setTimeout(() => {
			scheduled = null;
			options.onCatchUp();
		}, Math.random() * CATCH_UP_MAX_JITTER_MS);
	};

	onSettled(() => () => {
		if (scheduled !== null) {
			clearTimeout(scheduled);
		}
	});

	useCatchUpOnConnect(enabled, connected, catchUp, options.heldSince);

	createEffect(enabled, (isEnabled) => {
		if (!isEnabled) return;

		return subscribeToPageReturn(catchUp);
	});

	const isDown = createMemo(() => enabled() && !connected());
	createEffect(isDown, (down) => {
		if (!down) return;

		const interval = setInterval(catchUp, EVENTS_DOWN_CATCH_UP_MS);
		return () => clearInterval(interval);
	});

	return catchUp;
}

/**
 * Calls `onConnect` every time the stream comes up, skipping a first connect page load itself
 * waited for: only what happened while nothing was listening needs catching up on.
 */
function useCatchUpOnConnect(
	enabled: Accessor<boolean>,
	connected: Accessor<boolean>,
	onConnect: () => void,
	heldSince?: number,
) {
	let hasConnected = false;
	let listeningSince: number | null = null;

	createEffect(
		() => ({ isEnabled: enabled(), isConnected: connected() }),
		({ isEnabled, isConnected }) => {
			// while disabled nothing can be missed, so the wait for the next connect restarts when listening resumes
			if (!isEnabled) {
				listeningSince = null;
				return;
			}
			if (listeningSince === null) {
				listeningSince = Date.now();
			}

			if (!isConnected) return;

			const isFirstConnect = !hasConnected;
			hasConnected = true;
			if (
				isFirstConnect &&
				Date.now() - (heldSince ?? listeningSince) < LATE_FIRST_CONNECT_MS
			) {
				return;
			}

			onConnect();
		},
	);
}

const returnListeners = new Set<() => void>();
let foregroundTicker: ReturnType<typeof setInterval> | null = null;
let lastForegroundTickAt = 0;

/**
 * Notifies listeners when the page comes back from being away long enough (backgrounded tab,
 * suspended app, sleeping device) that the stream can't be trusted to have delivered everything.
 * Time away is the gap between foreground heartbeat ticks, since a suspended page never gets
 * the transition to hidden a return could otherwise be measured against. Returns an unsubscribe.
 */
function subscribeToPageReturn(listener: () => void) {
	returnListeners.add(listener);
	if (returnListeners.size === 1) {
		lastForegroundTickAt = Date.now();
		foregroundTicker = setInterval(noticeReturn, FOREGROUND_TICK_MS);
		document.addEventListener("visibilitychange", noticeReturn);
		// bfcache restores resume the page without a visibility change of their own
		window.addEventListener("pageshow", noticeReturn);
	}

	return () => {
		returnListeners.delete(listener);
		if (returnListeners.size > 0) return;

		if (foregroundTicker !== null) clearInterval(foregroundTicker);
		foregroundTicker = null;
		document.removeEventListener("visibilitychange", noticeReturn);
		window.removeEventListener("pageshow", noticeReturn);
	};
}

function noticeReturn() {
	if (document.visibilityState !== "visible") return;

	const awayFor = Date.now() - lastForegroundTickAt;
	lastForegroundTickAt = Date.now();

	// a quick tab away misses nothing the stream won't still deliver; catching up would be pure server load
	if (awayFor < CATCH_UP_AWAY_MS) return;

	for (const listener of returnListeners) {
		listener();
	}
}
