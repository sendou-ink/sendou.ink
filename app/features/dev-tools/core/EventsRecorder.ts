import {
	type EventsReadyState,
	eventsClient,
} from "~/features/events/events-client";
import type { ServerEvent } from "~/features/events/events-types";

const MAX_ENTRIES = 300;

type RecordedEvent =
	| { id: number; at: number; type: "event"; event: ServerEvent }
	| { id: number; at: number; type: "connection"; state: EventsReadyState };

let entries: RecordedEvent[] = [];
let nextId = 1;
let isInstalled = false;
const listeners = new Set<() => void>();

export function install() {
	if (isInstalled) return;
	isInstalled = true;

	eventsClient.addEventListener((event) => record({ type: "event", event }));
	eventsClient.subscribeToReadyState(() =>
		record({ type: "connection", state: eventsClient.getReadyState() }),
	);
}

/** Recorded entries, newest first. */
export function getSnapshot() {
	return entries;
}

export function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function clear() {
	entries = [];
	emit();
}

function record(
	entry:
		| { type: "event"; event: ServerEvent }
		| { type: "connection"; state: EventsReadyState },
) {
	entries = [
		{ ...entry, id: nextId++, at: Temporal.Now.instant().epochMilliseconds },
		...entries,
	].slice(0, MAX_ENTRIES);
	emit();
}

function emit() {
	for (const listener of listeners) {
		listener();
	}
}
