import { createSignal, type Signal } from "solid-js";

/**
 * `useState(initial)` semantics: the value is computed from `initial` once and then only changes
 * through the setter. A plain `createSignal(() => props.x)` is a derived signal instead, which
 * recomputes (dropping local writes) whenever what it read changes, e.g. after a revalidation.
 */
export function createSeededSignal<T>(initial: () => T): Signal<T> {
	let seeded = false;

	return createSignal<T>((prev) => {
		if (seeded) return prev as T;
		seeded = true;
		return initial();
	});
}
