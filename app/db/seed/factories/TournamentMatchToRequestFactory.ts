import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import { actAs } from "../core/actAs";
import { backdate } from "../core/backdate";
import { defineFactory } from "../core/defineFactory";

type InsertArgs = {
	matchId: number;
	tournamentTeamId: number;
	/** The team member asking. */
	requestedByUserId: number;
};

type Options = {
	/** When the TO was requested, for a request that should look older than now. */
	createdAt?: Temporal.Instant;
	/** Clears the request as this user, as an organizer taking it ("I'm on it") does. */
	clearedByUserId?: number;
};

/** Requests a TO to a match, as a member of one of its teams does on the match page. */
export const { create } = defineFactory({
	insert: async ({ requestedByUserId, ...args }: InsertArgs) => {
		const id = await actAs(requestedByUserId, () =>
			TournamentMatchRepository.insertToRequest(args),
		);

		return { id, matchId: args.matchId };
	},
	applyOptions: async (request, { createdAt, clearedByUserId }: Options) => {
		await backdate("TournamentMatchToRequest", request.id, { createdAt });

		if (clearedByUserId !== undefined) {
			await actAs(clearedByUserId, () =>
				TournamentMatchRepository.clearOpenToRequestByMatchId(request.matchId),
			);
		}
	},
});
