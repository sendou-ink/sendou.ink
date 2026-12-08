import type { LoaderFunctionArgs } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import { forbidden } from "~/utils/remix.server";
import { streamQueueBoardData } from "../tournament-stream-queue-utils.server";

export type StreamQueueLoaderData = Awaited<ReturnType<typeof loader>>;

/** The stream queues and the upcoming list, fetched by the broadcast dashboard's stream queue dialog. */
export const loader = async ({ params }: LoaderFunctionArgs) => {
	const user = requireUser();
	const { tournament } = await tournamentFromParams(params, { for: "view" });

	if (tournament.ctx.isFinalized || !tournament.isOrganizerOrStreamer(user)) {
		forbidden();
	}

	return streamQueueBoardData(tournament);
};
