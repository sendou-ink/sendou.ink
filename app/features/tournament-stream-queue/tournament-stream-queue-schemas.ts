import * as v from "valibot";
import { streamAccountSchema } from "~/features/live-streams/live-streams-schemas";
import { bracketIdx } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { _action, id, preprocess, safeJSONParse } from "~/utils/schema";

const channel = preprocess(safeJSONParse, streamAccountSchema);

export const streamQueueActionSchema = v.union([
	v.object({
		_action: _action("ADD_TO_QUEUE"),
		matchId: id,
		channel,
	}),
	v.object({
		_action: _action("ADD_PAIR_TO_QUEUE"),
		bracketIdx,
		roundNumber: id,
		teamOneId: id,
		teamTwoId: id,
		channel,
	}),
	v.object({
		_action: _action("REMOVE_FROM_QUEUE"),
		entryId: id,
	}),
	v.object({
		_action: _action("MOVE_IN_QUEUE"),
		entryId: id,
		direction: v.picklist(["UP", "DOWN"]),
	}),
	v.object({
		_action: _action("NEXT_MATCH"),
		channel,
		// the match shown as next when pressed: a second press, or a queue changed since, skips no match
		matchId: id,
	}),
	v.object({
		_action: _action("PUT_ON_STREAM"),
		entryId: id,
	}),
	v.object({
		_action: _action("RELEASE"),
		entryId: id,
	}),
]);
