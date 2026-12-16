import { isServer } from "@solidjs/web";
import { type Accessor, createSignal, isHydrating, onSettled } from "solid-js";

/** React's `useSyncExternalStore` for Solid: `getServerSnapshot()` on the server and the hydration render, the store's snapshot from then on. */
export function useExternalStore<T>(
	subscribe: (listener: () => void) => () => void,
	getSnapshot: () => T,
	getServerSnapshot: () => T,
): Accessor<T> {
	const initial =
		isServer || isHydrating() ? getServerSnapshot() : getSnapshot();
	// biome-ignore lint/complexity/noBannedTypes: the type createSignal's value overload takes
	const [value, setValue] = createSignal<T>(initial as Exclude<T, Function>);

	onSettled(() => {
		const sync = () => setValue(() => getSnapshot());
		sync();

		return subscribe(sync);
	});

	return value;
}
