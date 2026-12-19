import * as v from "valibot";
import { streamAccountSchema } from "~/features/live-streams/live-streams-schemas";
import { bracketIdx } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { id } from "~/utils/schema";

export const addToQueueSchema = v.object({
	tournamentId: id,
	matchId: id,
	channel: streamAccountSchema,
});

export const addPairToQueueSchema = v.object({
	tournamentId: id,
	bracketIdx,
	roundNumber: id,
	teamOneId: id,
	teamTwoId: id,
	channel: streamAccountSchema,
});

/** A stream queue entry a mutation acts on. */
export const streamQueueEntryRefSchema = v.object({
	tournamentId: id,
	entryId: id,
});

export const moveInQueueSchema = v.object({
	tournamentId: id,
	entryId: id,
	direction: v.picklist(["UP", "DOWN"]),
});

export const nextMatchSchema = v.object({
	tournamentId: id,
	channel: streamAccountSchema,
	// the match shown as next when pressed: a second press, or a queue changed since, skips no match
	matchId: id,
});
