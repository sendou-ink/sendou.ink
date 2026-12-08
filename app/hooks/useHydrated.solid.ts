// twin-of: useHydrated.ts@f0fcaf1508af
import { isServer } from "@solidjs/web";
import { type Accessor, createSignal, isHydrating, onSettled } from "solid-js";

/** False on the server and the hydration render, true from then on (a component mounting later starts with true). */
export function useHydrated(): Accessor<boolean> {
	const [hydrated, setHydrated] = createSignal(!isServer && !isHydrating());

	onSettled(() => {
		setHydrated(true);
	});

	return hydrated;
}
