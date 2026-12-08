// twin-of: hooks.ts@7c35b6650067
import type { Accessor } from "solid-js";
import { useExternalStore } from "~/hooks/useExternalStore";
import type {
	PersistedDefinition,
	PersistedMapDefinition,
} from "./persisted-state";
import * as PersistedState from "./persisted-state";

const NO_ENTRIES = {};

/** State backed by a persisted definition, in sync across components and tabs. Setter takes a value or updater. */
export function usePersistedState<T>(
	definition: PersistedDefinition<T>,
): [Accessor<T>, (next: T | ((previous: T) => T)) => void] {
	const value = useExternalStore(
		(listener) => PersistedState.subscribe(definition, listener),
		() => PersistedState.read(definition),
		() => definition.default,
	);

	const write = (next: T | ((previous: T) => T)) => {
		PersistedState.write(
			definition,
			typeof next === "function"
				? (next as (previous: T) => T)(PersistedState.read(definition))
				: next,
		);
	};

	return [value, write];
}

/** Read-only view of a persisted map definition; write entries via `PersistedState.writeMapEntry`. */
export function usePersistedMapState<T>(
	definition: PersistedMapDefinition<T>,
): Accessor<Record<string, T>> {
	return useExternalStore(
		(listener) => PersistedState.subscribeMap(definition, listener),
		() => PersistedState.readMap(definition),
		() => NO_ENTRIES,
	);
}
