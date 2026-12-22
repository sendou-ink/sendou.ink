import type { LoaderFunctionArgs } from "react-router";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import { parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import type { GetCastedTournamentMatchesResponse } from "../schema";

export const loader = async ({ params }: LoaderFunctionArgs) => {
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
