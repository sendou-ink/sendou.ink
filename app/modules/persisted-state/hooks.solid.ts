import { isServer } from "@solidjs/web";
import { type Accessor, createSignal, isHydrating, onSettled } from "solid-js";
import type {
	PersistedDefinition,
	PersistedMapDefinition,
} from "./persisted-state";
import * as PersistedState from "./persisted-state";

/** State backed by a persisted definition, in sync across components and tabs. Setter takes a value or updater. */
export function usePersistedState<T>(
	definition: PersistedDefinition<T>,
): [Accessor<T>, (next: T | ((previous: T) => T)) => void] {
	const initial =
		isServer || isHydrating()
			? definition.default
			: PersistedState.read(definition);
	// biome-ignore lint/complexity/noBannedTypes: createSignal's value overload is typed with Function
	const [value, setValue] = createSignal<T>(initial as Exclude<T, Function>);

	onSettled(() => {
		const sync = () => setValue(() => PersistedState.read(definition));
		sync();

		return PersistedState.subscribe(definition, sync);
	});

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
	const [value, setValue] = createSignal<Record<string, T>>(
		isServer || isHydrating() ? {} : PersistedState.readMap(definition),
	);

	onSettled(() => {
		const sync = () => setValue(() => PersistedState.readMap(definition));
		sync();

		return PersistedState.subscribeMap(definition, sync);
	});

	return value;
}
