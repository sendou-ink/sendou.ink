import { invariant } from "~/utils/invariant";
import type { BracketData, ReportResultInput } from "../types";
import { Store } from "./store";
import { Propagator } from "./traversal";

/** Like `reportResult` for many results in a row (e.g. playing a bracket out), cloning the data once instead of once per result. `data` is the working copy, updated by each `report`. */
export function resultSession(data: BracketData) {
	const store = new Store(data);
	const propagator = new Propagator(store);

	return {
		data: store.data,
		report(input: ReportResultInput) {
			const stored = store.matchById(input.matchId);
			invariant(stored, "Match not found");

			propagator.updateMatch(stored, input);
		},
	};
}
