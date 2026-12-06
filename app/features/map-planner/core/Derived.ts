/**
 * A value computed from stores that tell when they change (the editor, the selection, the
 * tools), whose subscribers hear only of changes of the value itself, as `isEqual` judges them.
 * How a part of the UI follows only what it shows of the plan and not, say, every step of a drag.
 * Framework-free: React reads one with `useSyncExternalStore`, a signal library by subscribing.
 */

/** See {@link create}. */
export interface Derived<T> {
	/** The value now, the very same object as long as it is equal to the one before. */
	get: () => T;
	/** Calls `listener` whenever the value changes, returns the unsubscribe function. */
	subscribe: (listener: () => void) => () => void;
}

/** A store of what `compute` makes of `sources`, computed again on each change of any of them. */
export function create<T>({
	sources,
	compute,
	isEqual = Object.is,
}: {
	sources: Array<{ subscribe: (listener: () => void) => () => void }>;
	compute: () => T;
	isEqual?: (a: T, b: T) => boolean;
}): Derived<T> {
	let cached: { value: T } | null = null;

	const get = () => {
		const next = compute();
		if (cached && isEqual(cached.value, next)) return cached.value;

		cached = { value: next };
		return next;
	};

	return {
		get,
		subscribe: (listener) => {
			let last = get();
			const onSourceChange = () => {
				const next = get();
				if (next === last) return;

				last = next;
				listener();
			};
			const unsubscribes = sources.map((source) =>
				source.subscribe(onSourceChange),
			);
			return () => {
				for (const unsubscribe of unsubscribes) unsubscribe();
			};
		},
	};
}
