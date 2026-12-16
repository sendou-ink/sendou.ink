import type { JSX } from "@solidjs/web";
import { createContext, useContext } from "solid-js";
import { useTierList } from "../hooks/useTierList";

const TierListContext = createContext<ReturnType<typeof useTierList>>();

export function TierListProvider(props: { children: JSX.Element }) {
	const state = useTierList();

	return <TierListContext value={state}>{props.children}</TierListContext>;
}

/** The tier list maker's state, see `useTierList`. */
export function useTierListState() {
	return useContext(TierListContext);
}
