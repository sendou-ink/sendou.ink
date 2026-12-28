import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { parseParams } from "~/utils/http-errors.server";
import { idObject } from "~/utils/schema";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetCastedTournamentMatchesResponse } from "../schema";

export const middleware = publicApiMiddleware;

export const GET = async ({ params }: HandlerArgs) => {
	const { id: tournamentId } = parseParams({
		params,
		schema: idObject,
	});

	const { ctx } = await requireVisibleTournament(tournamentId);
	// nothing is cast anymore, though the on-stream entries stay for the channels' broadcasts
	const queue = ctx.isFinalized ? [] : ctx.streamQueue;
	const publicEntries = queue
		.filter(StreamQueue.isPublic)
		.flatMap((entry) =>
			entry.matchId === null ? [] : [{ ...entry, matchId: entry.matchId }],
		);

	const result: GetCastedTournamentMatchesResponse = {
		current: publicEntries
			.filter((entry) => entry.isOnStream)
			.map((entry) => ({
				matchId: entry.matchId,
				channel: castChannel(entry),
			})),
		future: publicEntries
			.filter((entry) => !entry.isOnStream)
			.map((entry) => ({
				matchId: entry.matchId,
				channel: castChannel(entry),
			})),
	};

	return Response.json(result);
};

function castChannel(castAccount: StreamAccount) {
	return {
		type: castAccount.platform,
		channelId: castAccount.account,
		url: LiveStream.url(castAccount),
	};
}
