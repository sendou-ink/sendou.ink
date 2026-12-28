import * as v from "valibot";
import type { PlusVoteFromFE } from "~/features/plus-voting/core";
import { assertType } from "~/utils/types";
import { PLUS_DOWNVOTE, PLUS_UPVOTE } from "./plus-voting-constants";

const voteSchema = v.object({
	votedId: v.number(),
	score: v.pipe(
		v.number(),
		v.check((val) => [PLUS_DOWNVOTE, PLUS_UPVOTE].includes(val)),
	),
});

assertType<v.InferOutput<typeof voteSchema>, PlusVoteFromFE>();

export const votesSchema = v.array(voteSchema);
