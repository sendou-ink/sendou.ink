// twin-of: useDerived.ts@e9c6c0017b94
import type { Accessor } from "solid-js";
import { useExternalStore } from "~/hooks/useExternalStore";
import type * as Derived from "../core/Derived";

/** The value of the store `create` makes when the component is created, as an accessor following its changes. */
export function useDerived<T>(create: () => Derived.Derived<T>): Accessor<T> {
	const derived = create();

	return useExternalStore(derived.subscribe, derived.get, derived.get);
}
