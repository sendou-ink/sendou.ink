/** Pure bracket engine, no I/O: callers hydrate BracketData via BracketRepository and persist the returned delta. */

export { create } from "./create";
export {
	eliminationGroupCount,
	roundRobinGroupCount,
	swissRoundCount,
	thirdPlaceMatchLinkable,
} from "./create/settings";
export {
	eliminationRoundCounts,
	losersRoundOfWinnersRound,
	unneededBracketResetMatchIds,
} from "./elimination-rounds";
export { matchHasResultDownstream } from "./propagation/downstream-result";
export { endDroppedTeamMatches } from "./propagation/dropped-teams";
export {
	type FeederMatch,
	feederMatchesByMatchId,
	nextMatchIdsByMatchId,
} from "./propagation/next-matches";
export { reportResult } from "./propagation/report-result";
/** @internal */
export { resetMatchResults } from "./propagation/reset-result";
export {
	endSet,
	reopenMatch,
	reportGameResult,
	undoGameResult,
} from "./propagation/set";
export * from "./status";
export { generateRound, groupHasActiveTeams } from "./swiss/pairing";
export * from "./types";
