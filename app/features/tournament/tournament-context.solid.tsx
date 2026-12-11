// twin-of: tournament-context.tsx@2efa7f94f1eb
import type { JSX } from "@solidjs/web";
import { type Accessor, createContext, useContext } from "solid-js";
import type { TournamentLoaderData } from "~/features/tournament/loaders/to.$id.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";

// outside the to.$id route module on purpose: HMR re-executing a route module gives a context
// created there a new identity, leaving sibling route modules reading the stale one (null)
const TournamentContext = createContext<Accessor<Tournament> | null>(null);

/** Rendered by the tournament layout, and again by views loading their own bracket match data to override it. */
export function TournamentProvider(props: {
	tournament: Tournament;
	children: JSX.Element;
}) {
	return (
		<TournamentContext value={() => props.tournament}>
			{props.children}
		</TournamentContext>
	);
}

/** The tournament being viewed, rebuilt when the tournament layout's loader data revalidates. */
export function useTournament(): Accessor<Tournament> {
	const tournament = useContext(TournamentContext);
	if (!tournament) {
		throw new Error("useTournament must be used within TournamentProvider");
	}
	return tournament;
}

/** What the tournament layout shares with its child routes (React Router's outlet context there). */
export interface TournamentLayoutContextValue {
	bracketExpanded: Accessor<boolean>;
	setBracketExpanded: (expanded: boolean) => void;
	friendCodes: Accessor<TournamentLoaderData["friendCodes"]>;
	preparedMaps: Accessor<TournamentLoaderData["preparedMaps"]>;
	vods: Accessor<NonNullable<TournamentLoaderData["vods"]>>;
}

export const TournamentLayoutContext =
	createContext<TournamentLayoutContextValue>();

/** `bracketExpanded` is an accessor. */
export function useBracketExpanded() {
	const { bracketExpanded, setBracketExpanded } = useContext(
		TournamentLayoutContext,
	);

	return { bracketExpanded, setBracketExpanded };
}

export function useTournamentFriendCodes() {
	return useContext(TournamentLayoutContext).friendCodes;
}

export function useTournamentPreparedMaps() {
	return useContext(TournamentLayoutContext).preparedMaps;
}

export function useTournamentVods() {
	return useContext(TournamentLayoutContext).vods;
}
