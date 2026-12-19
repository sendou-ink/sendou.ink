import { createContext, useContext } from "solid-js";
import { useMutation } from "~/hooks/useMutation";
import * as mutations from "./api/tournament-bracket-mutations";

type BracketsPageMutations = ReturnType<typeof useBracketsPageMutations>;

/** The brackets page's mutations whose callers unmount once they land (the check-in, the start dialog, the finalize dialog). */
export const BracketsPageMutationsContext =
	createContext<BracketsPageMutations>();

/** Creates the mutations of {@link BracketsPageMutationsContext}, in the brackets page that outlives their callers. */
export function useBracketsPageMutations() {
	return {
		startBracket: useMutation(mutations.startBracket),
		prepareMaps: useMutation(mutations.prepareMaps),
		checkInToBracket: useMutation(mutations.checkInToBracket),
		finalizeTournament: useMutation(mutations.finalizeTournament),
	};
}

/** The brackets page's mutations, see {@link BracketsPageMutationsContext}. */
export function useBracketsPage() {
	const pageMutations = useContext(BracketsPageMutationsContext);
	if (!pageMutations) {
		throw new Error("useBracketsPage must be used within the brackets page");
	}

	return pageMutations;
}
