export type GlobalStatusState =
	| "SQ_PREPARING"
	| "SQ_QUEUED"
	| "SQ_EXPIRED"
	| "SQ_READY_CHECK"
	| "SQ_MATCH"
	| "TO_CHECKIN"
	| "TO_MATCH"
	| "TO_WAITING_FOR_MATCH"
	| "TO_WAITING_FOR_CAST"
	| "TO_WAITING_FOR_STATION"
	| "TO_WAITING_FOR_BRACKET"
	| "LOBBY_WAITING"
	| "LOBBY_READY_CHECK"
	| "LOBBY_IN_ROOM"
	| "LOBBY_MATCH";

export interface GlobalStatus {
	state: GlobalStatusState;
	/** Page the indicator links to e.g. the SendouQ match page. */
	url: string;
	/** Bracket match the brackets page `url` scrolls to, e.g. the one the team is waiting on. */
	scrollToMatchId?: number;
	/** Logo shown instead of the default state icon, e.g. the tournament's logo. */
	logoUrl?: string;
	/** Current SendouQ group fill shown after the state text, e.g. 2/4 members. */
	groupSize?: { members: number; max: number };
	/** Count shown as a badge e.g. likes received while in queue. */
	count?: number;
	/** Highlights the count badge when it calls for the user's attention. */
	countNeedsAction?: boolean;
	/** SendouQ group the queued status belongs to, scoping the likes seen tracking. */
	groupId?: number;
	/** When the queued group drops out of the looking pool, flipping the status to `SQ_EXPIRED`. */
	expiresAt?: number;
	/** Tournament a `TO_` state is about. */
	tournamentName?: string;
	/** Round of the tournament match being played or waited on, e.g. "Winners Round 3". */
	roundName?: string;
	/** Bracket of the tournament the team waits on to start, e.g. "Top cut". */
	bracketName?: string;
	/** When the waited on bracket starts (ms timestamp), known when it has a start time of its own. */
	bracketStartsAt?: number;
	/** Station of a LAN tournament the match is queued on. */
	station?: { name: string; locationNote: string | null };
	/** Estimated start of the match (ms timestamps) when it's not played yet, LAN tournaments only. */
	eta?: { earliest: number; latest: number };
	/** When the check-in closes (ms timestamp), known for the registration check-in only. */
	checkInClosesAt?: number;
	/** SendouQ match of the `SQ_MATCH` state. */
	sqMatchId?: number;
	/** Game of the SendouQ match being played, starting from 1. */
	gameNumber?: number;
}
