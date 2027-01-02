import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
} from "solid-js";
import { renderTimeNow } from "~/utils/render-time";

interface AutoRerenderOptions {
	alignTo: Temporal.Instant;
}

const EVERY_TO_MS = {
	second: 1000,
	"ten seconds": 10_000,
	minute: 60_000,
} as const;

interface TickStore {
	subscribe: (listener: () => void) => () => void;
	getSnapshot: () => number;
}

const tickStores = new Map<string, TickStore>();

function getTickStore(everyMs: number, alignToMs: number): TickStore {
	const key = `${everyMs}:${alignToMs}`;
	const existing = tickStores.get(key);
	if (existing) return existing;

	const listeners = new Set<() => void>();
	let timeout: ReturnType<typeof setTimeout>;

	const scheduleNextTick = () => {
		const elapsed = Temporal.Now.instant().epochMilliseconds - alignToMs;
		const remainder = ((elapsed % everyMs) + everyMs) % everyMs;
		timeout = setTimeout(() => {
			for (const listener of listeners) {
				listener();
			}
			scheduleNextTick();
		}, everyMs - remainder);
	};

	const store: TickStore = {
		subscribe(listener) {
			listeners.add(listener);
			if (listeners.size === 1) scheduleNextTick();
			return () => {
				listeners.delete(listener);
				if (listeners.size === 0) {
					clearTimeout(timeout);
					tickStores.delete(key);
				}
			};
		},
		getSnapshot: () =>
			Math.floor(
				(Temporal.Now.instant().epochMilliseconds - alignToMs) / everyMs,
			),
	};
	tickStores.set(key, store);
	return store;
}

function tickOf(everyMs: number, alignToMs: number) {
	return Math.floor((renderTimeNow() - alignToMs) / everyMs);
}

/**
 * The time of the latest tick, updating periodically. Readers on the same interval and `alignTo` share one timer,
 * ticking at exactly `alignTo + N*interval`. `options` can be an accessor. The server render and the hydration
 * read the server render's time, the real clock follows at once.
 */
export function useAutoRerender(
	every?: "second" | "ten seconds",
): Accessor<Temporal.Instant>;
export function useAutoRerender(
	every: "minute",
	options: AutoRerenderOptions | (() => AutoRerenderOptions),
): Accessor<Temporal.Instant>;
export function useAutoRerender(
	every: "second" | "ten seconds" | "minute" = "second",
	options?: AutoRerenderOptions | (() => AutoRerenderOptions),
): Accessor<Temporal.Instant> {
	const everyMs = EVERY_TO_MS[every];
	const alignToMs = createMemo(() => {
		const resolved = typeof options === "function" ? options() : options;
		return resolved?.alignTo.epochMilliseconds ?? 0;
	});
	const [tick, setTick] = createSignal(() => tickOf(everyMs, alignToMs()));

	createEffect(alignToMs, (alignTo) => {
		const store = getTickStore(everyMs, alignTo);
		const sync = () => setTick(store.getSnapshot());
		sync();
		return store.subscribe(sync);
	});

	return () =>
		Temporal.Instant.fromEpochMilliseconds(alignToMs() + tick() * everyMs);
}
