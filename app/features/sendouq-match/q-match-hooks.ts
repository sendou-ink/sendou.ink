import {
	type Accessor,
	createContext,
	type Store,
	type StoreSetter,
	useContext,
} from "solid-js";
import type {
	SendouQMatchData,
	SendouQMatchReportedWeapons,
} from "./api/q-match-queries";

/**
 * The match of the SendouQ match page (`queries.sqMatch`), for the page's header, banner and tabs: an optimistic
 * store, showing the guesses of the mutations in flight (`guess`) until they settle.
 */
export const SendouQMatchContext = createContext<{
	data: Store<SendouQMatchData>;
	guess: StoreSetter<SendouQMatchData>;
}>();

/** The weapons reported for the match of the SendouQ match page (`queries.sqMatchReportedWeapons`). */
export const SendouQMatchReportedWeaponsContext =
	createContext<Accessor<SendouQMatchReportedWeapons>>();

/** The match of the SendouQ match page, a store. */
export function useSendouQMatch() {
	return useContext(SendouQMatchContext).data;
}

/** Writes a mutation's guess of the match into it, called from `useMutation`'s `optimistic`. */
export function useSendouQMatchGuess() {
	return useContext(SendouQMatchContext).guess;
}

/** The weapons reported for the match of the SendouQ match page, an accessor. */
export function useSendouQMatchReportedWeapons() {
	return useContext(SendouQMatchReportedWeaponsContext);
}
