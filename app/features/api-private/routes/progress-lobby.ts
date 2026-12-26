import * as v from "valibot";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import * as LobbySet from "~/features/lobbies/core/LobbySet";
import * as LobbyMatchRepository from "~/features/lobbies/LobbyMatchRepository.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { badRequest } from "~/utils/http-errors.server";
import { id } from "~/utils/schema";

const userIds = v.optional(v.array(id), []);

const progressLobbySchema = v.object({
	lobbyId: id,
	lateWaitlistedUserIds: userIds,
	playedSetCount: v.optional(v.number(), 0),
	reportedMapCount: v.optional(v.number(), 0),
	isDisputed: v.optional(v.boolean(), false),
	leftUserIds: userIds,
});

/**
 * Starts a lobby whose room is checked in and plays it forward, for e2e tests: the progression has to run in the
 * server's process. Answers with who plays on which side of the set left being played.
 */
export const POST = defineHandler(
	{ body: progressLobbySchema },
	async ({ body: { lobbyId, ...options } }) => {
		if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
			badRequest();
		}

		const LobbyFactory = await import("~/db/seed/factories/LobbyFactory");
		await LobbyFactory.progress(lobbyId, options);

		const latestSet = (
			await LobbyMatchRepository.findAllSetsByLobbyId(lobbyId)
		).at(-1);
		const setPlayed =
			latestSet && !LobbySet.isFinished(latestSet) ? latestSet : null;

		return Response.json({
			alphaUserIds: setPlayed ? LobbySet.playersOf(setPlayed, "ALPHA") : [],
			bravoUserIds: setPlayed ? LobbySet.playersOf(setPlayed, "BRAVO") : [],
			sittingOutUserIds: (setPlayed?.participants ?? [])
				.filter((participant) => participant.side === null)
				.map((participant) => participant.userId),
		});
	},
);
