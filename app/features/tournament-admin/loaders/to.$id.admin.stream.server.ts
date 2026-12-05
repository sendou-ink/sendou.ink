import { type LoaderFunctionArgs, redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import { streamQueueBoardData } from "~/features/tournament-stream-queue/tournament-stream-queue-utils.server";
import { tournamentPage } from "~/utils/urls";

export type TournamentAdminStreamLoaderData = Awaited<
	ReturnType<typeof loader>
>;

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const user = requireUser();
	const { tournament, tournamentId } = await tournamentFromParams(params, {
		for: "view",
	});

	if (tournament.ctx.isFinalized || !tournament.isOrganizerOrStreamer(user)) {
		throw redirect(tournamentPage(tournamentId));
	}

	return {
		...(await streamQueueBoardData(tournament)),
		canEditChannels: tournament.isOrganizer(user),
	};
};
