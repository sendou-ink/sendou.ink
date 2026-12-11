// twin-of: match-stations-context.tsx@a66fbd72ebb1
import type { JSX } from "@solidjs/web";
import { type Accessor, createContext, useContext } from "solid-js";
import type { MatchStation } from "./core/MatchStations";

const MatchStationsContext = createContext<
	Accessor<Partial<Record<number, MatchStation>>>
>(() => ({}));

/** Stations the matches below are queued on, for the station chips of the bracket's match cards. */
export function MatchStationsProvider(props: {
	value: Partial<Record<number, MatchStation>>;
	children: JSX.Element;
}) {
	return (
		<MatchStationsContext value={() => props.value}>
			{props.children}
		</MatchStationsContext>
	);
}

/** Station the match is queued on, `undefined` when none (or outside a LAN tournament's bracket). */
export function useMatchStation(
	matchId: Accessor<number>,
): Accessor<MatchStation | undefined> {
	const stations = useContext(MatchStationsContext);

	return () => stations()[matchId()];
}
