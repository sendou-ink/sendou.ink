import { type Accessor, createContext, useContext } from "solid-js";
import { useKeyedMutation, useMutation } from "~/hooks/useMutation";
import * as mutations from "./api/tournament-lfg-mutations";
import type { TournamentLfgData } from "./api/tournament-lfg-queries";

type LfgPageMutations = ReturnType<typeof useLfgPageMutations>;

interface LfgPageContextValue {
	data: Accessor<TournamentLfgData>;
	/** Created by the page: a group's card moves between the lists (or goes) once the change it made lands. */
	mutations: LfgPageMutations;
}

/** The `/to/:id/looking` page's data and mutations, for its components. */
export const LfgPageContext = createContext<LfgPageContextValue>();

/** Creates the mutations of {@link LfgPageContext}, in the page that outlives their callers. */
export function useLfgPageMutations() {
	return {
		joinQueue: useMutation(mutations.joinQueue),
		likeGroup: useKeyedMutation(mutations.likeGroup),
		unlikeGroup: useKeyedMutation(mutations.unlikeGroup),
		acceptGroup: useKeyedMutation(mutations.acceptGroup),
		giveManager: useKeyedMutation(mutations.giveManager),
		removeManager: useKeyedMutation(mutations.removeManager),
		setStayAsSub: useMutation(mutations.setStayAsSub),
		leaveGroup: useMutation(mutations.leaveGroup),
		deleteGroup: useMutation(mutations.deleteGroup),
		deleteSub: useMutation(mutations.deleteSub),
	};
}

/** The LFG page's data and mutations, see {@link LfgPageContext}. */
export function useLfgPage() {
	const value = useContext(LfgPageContext);
	if (!value) {
		throw new Error("useLfgPage must be used within the LFG page");
	}

	return value;
}
