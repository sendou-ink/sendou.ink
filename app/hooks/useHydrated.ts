import { isServer } from "@solidjs/web";
import { type Accessor, createSignal, isHydrating, onSettled } from "solid-js";

/** False on the server and the hydration render, true from then on (a component mounting later starts with true). */
export function useHydrated(): Accessor<boolean> {
	if (!isServer && !isHydrating()) return alwaysHydrated;

	const [hydrated, setHydrated] = createSignal(false);

	onSettled(() => {
		setHydrated(true);
	});

	return hydrated;
}

const alwaysHydrated = () => true;
