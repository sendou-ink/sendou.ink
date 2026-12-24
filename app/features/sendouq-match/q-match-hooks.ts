import { type Accessor, createContext, type Store, useContext } from "solid-js";
import type {
	SendouQMatchData,
	SendouQMatchReportedWeapons,
} from "./api/q-match-queries";

/** The match of the SendouQ match page (`queries.sqMatchDetails`), for the page's header, banner and tabs: a store. */
export const SendouQMatchContext = createContext<Store<SendouQMatchData>>();

/** The weapons reported for the match of the SendouQ match page (`queries.sqMatchReportedWeapons`). */
export const SendouQMatchReportedWeaponsContext =
	createContext<Accessor<SendouQMatchReportedWeapons>>();

/** The match of the SendouQ match page, a store. */
export function useSendouQMatch() {
	return useContext(SendouQMatchContext);
}

/** The weapons reported for the match of the SendouQ match page, an accessor. */
export function useSendouQMatchReportedWeapons() {
	return useContext(SendouQMatchReportedWeaponsContext);
}
