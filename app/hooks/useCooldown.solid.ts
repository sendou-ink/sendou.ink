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

	let secondsLeft = secondsLeftAt(until, Date.now());
	const listeners = new Set<() => void>();
	let timeout: ReturnType<typeof setTimeout> | undefined;

	const scheduleNextTick = () => {
		const now = Date.now();
		if (now >= until) return;

		const msIntoSecond = ((until - now) % 1000) + 1;
		timeout = setTimeout(() => {
			secondsLeft = secondsLeftAt(until, Date.now());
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
				secondsLeft = secondsLeftAt(until, Date.now());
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
	const [tick, setTick] = createSignal(0);
	const currentUntil = createMemo(until);

	createEffect(currentUntil, (value) => {
		if (value === null) return;

		return getCooldownStore(value).subscribe(() =>
			setTick((previous) => previous + 1),
		);
	});

	return createMemo(() => {
		tick();
		const value = currentUntil();
		if (value === null) return 0;

		return getCooldownStore(value).getSnapshot();
	});
}
