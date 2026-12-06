import * as React from "react";
import type * as Derived from "../core/Derived";

/** The value of the store `create` makes on the first render, re-rendering only when it changes. */
export function useDerived<T>(create: () => Derived.Derived<T>): T {
	const [derived] = React.useState(create);

	return React.useSyncExternalStore(
		derived.subscribe,
		derived.get,
		derived.get,
	);
}
