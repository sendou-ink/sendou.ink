import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { parseParams } from "~/utils/http-errors.server";
import { idObject } from "~/utils/schema";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentStreamsResponse } from "../schema";

export const middleware = publicApiMiddleware;

export const GET = async ({ params }: HandlerArgs) => {
	const { id: tournamentId } = parseParams({
		params,
		schema: idObject,
	});

	await requireVisibleTournament(tournamentId);

	const { participantStreams, castStreams } =
		await TournamentRepository.findStreamsByTournamentId(tournamentId);

	const result: GetTournamentStreamsResponse = [
		...participantStreams.map((stream) => ({
			type: "PLAYER" as const,
			userId: stream.userId,
			platform: stream.platform,
			channelId: stream.account,
			url: LiveStream.url(stream),
			viewerCount: stream.viewerCount,
		})),
		...castStreams.map((stream) => ({
			type: "CAST" as const,
			platform: stream.platform,
			channelId: stream.account,
			url: LiveStream.url(stream),
			viewerCount: stream.viewerCount,
		})),
	].sort((a, b) => b.viewerCount - a.viewerCount);

	return Response.json(result);
};
