import { requireUser } from "~/features/auth/core/user.server";
import {
	broadcastGameSignalSchema,
	broadcastParamsSchema,
} from "~/features/broadcast/broadcast-schemas";
import { requireBroadcastProducer } from "~/features/broadcast/broadcast-utils.server";
import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import { CAST_LAYOUT } from "../broadcast-cast-layout.server";
import * as CastChannel from "../core/CastChannel";

/** The scanner watching the game feed telling the games it sees starting and ending, see `Producer.applyGameSignal`. */
export const POST = defineHandler(
	{
		params: broadcastParamsSchema,
		body: broadcastGameSignalSchema,
	},
	async ({ params, body }) => {
		const user = requireUser();
		const tournament = await tournamentFromDB(params.id);
		requireBroadcastProducer(tournament, user);
		notFoundIfNullish(
			CastChannel.findBySlug(tournament.ctx.castAccounts, params.channel),
		);

		await BroadcastHub.applyGameSignal({
			tournamentId: tournament.ctx.id,
			slug: params.channel,
			layout: CAST_LAYOUT,
			signal: body,
		});

		return null;
	},
);
