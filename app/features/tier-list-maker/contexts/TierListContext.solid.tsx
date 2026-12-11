// twin-of: TierListContext.tsx@0206773e3080
import type { JSX } from "@solidjs/web";
import { createContext, useContext } from "solid-js";
import { useTierList } from "../hooks/useTierList";

type TierListContextType = ReturnType<typeof useTierList>;

const TierListContext = createContext<TierListContextType | null>(null);

export function TierListProvider(props: { children: JSX.Element }) {
	const state = useTierList();

	return <TierListContext value={state}>{props.children}</TierListContext>;
}

/** The tier list maker's state, see `useTierList`. */
export function useTierListState() {
	const context = useContext(TierListContext);
	if (!context) {
		throw new Error("useTierListState must be used within TierListProvider");
	}
	return context;
}
