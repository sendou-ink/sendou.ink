import type { Tables } from "~/db/tables";

export type PlusVoteFromFE = Pick<Tables["PlusVote"], "votedId" | "score">;
