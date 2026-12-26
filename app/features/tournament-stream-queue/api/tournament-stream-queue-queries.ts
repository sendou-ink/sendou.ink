import { query } from "@solidjs/router";
import { requireUser } from "~/features/auth/core/user.server";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import { redirect } from "~/utils/http";
import { forbidden } from "~/utils/http-errors.server";
import { streamQueueBoardData } from "../tournament-stream-queue-utils.server";

/** The stream queues and the upcoming list, read by the broadcast dashboard's stream queue dialog as it opens. */
export const streamQueueBoard = query(async (tournamentId: string) => {
	"use server";

	const user = requireUser();
	const { tournament } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "view" },
	);

	if (tournament.ctx.isFinalized || !tournament.isOrganizerOrStreamer(user)) {
		forbidden();
	}

	return streamQueueBoardData(tournament);
}, "streamQueueBoard");

/**
 * The stream queues and the upcoming list of the `/to/:id/admin/stream` tab, for the organizers and streamers of an
 * unfinalized tournament; anyone else is redirected to the tournament.
 */
export const tournamentAdminStream = query(async (tournamentId: string) => {
	"use server";

	const user = requireUser();
	const { tournament } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "view" },
	);

	if (tournament.ctx.isFinalized || !tournament.isOrganizerOrStreamer(user)) {
		throw redirect(
			tournamentLandingPage({
				tournamentId: tournament.ctx.id,
				status: tournament.status,
			}),
		);
	}

	return {
		...(await streamQueueBoardData(tournament)),
		canEditChannels: tournament.isOrganizer(user),
	};
}, "tournamentAdminStream");
