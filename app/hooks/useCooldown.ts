import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
} from "solid-js";

interface CooldownStore {
	subscribe: (listener: () => void) => () => void;
	getSnapshot: () => number;
}

const cooldownStores = new Map<number, CooldownStore>();

function secondsLeftAt(until: number, now: number) {
	return Math.max(0, Math.ceil((until - now) / 1000));
}

function getCooldownStore(until: number): CooldownStore {
	const existing = cooldownStores.get(until);
	if (existing) return existing;

	let secondsLeft = secondsLeftAt(
		until,
		Temporal.Now.instant().epochMilliseconds,
	);
	const listeners = new Set<() => void>();
	let timeout: ReturnType<typeof setTimeout> | undefined;

	const scheduleNextTick = () => {
		const now = Temporal.Now.instant().epochMilliseconds;
		if (now >= until) return;

		const msIntoSecond = ((until - now) % 1000) + 1;
		timeout = setTimeout(() => {
			secondsLeft = secondsLeftAt(
				until,
				Temporal.Now.instant().epochMilliseconds,
			);
			for (const listener of listeners) {
				listener();
			}
			scheduleNextTick();
		}, msIntoSecond);
	};

	const store: CooldownStore = {
		subscribe(listener) {
			listeners.add(listener);
			if (listeners.size === 1) {
				secondsLeft = secondsLeftAt(
					until,
					Temporal.Now.instant().epochMilliseconds,
				);
				scheduleNextTick();
			}
			return () => {
				listeners.delete(listener);
				if (listeners.size === 0) {
					clearTimeout(timeout);
					cooldownStores.delete(until);
				}
			};
		},
		getSnapshot: () => secondsLeft,
	};
	cooldownStores.set(until, store);
	return store;
}

/** Seconds left until `until` (ms timestamp), ticking down once a second; 0 for `null`. */
export function useCooldown(until: Accessor<number | null>): Accessor<number> {
	const currentUntil = createMemo(until);
	const [secondsLeft, setSecondsLeft] = createSignal(() => {
		const value = currentUntil();

		return value === null
			? 0
			: secondsLeftAt(value, Temporal.Now.instant().epochMilliseconds);
	});

	createEffect(currentUntil, (value) => {
		if (value === null) return;

		const store = getCooldownStore(value);
		const sync = () => setSecondsLeft(store.getSnapshot());
		const unsubscribe = store.subscribe(sync);
		sync();

		return unsubscribe;
	});

	return secondsLeft;
}
