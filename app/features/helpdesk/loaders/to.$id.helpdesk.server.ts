import type { LoaderFunctionArgs } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import { notFound } from "~/utils/remix.server";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import * as HelpdeskInbox from "../HelpdeskInbox.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
	const { tournament, tournamentId, user } = await tournamentFromParams(
		params,
		{ for: "view" },
	);
	if (!TournamentHelpdesk.settingsOf(tournament.ctx.settings).enabled) {
		notFound();
	}

	if (user && tournament.isOrganizer(user)) {
		const inbox = await HelpdeskInbox.load({ request, user, tournamentId });

		return { type: "INBOX" as const, inbox, chatRooms: inbox.chatRooms };
	}

	const requester = requireUser();
	const team = tournament.teamMemberOfByUser(requester);
	const posts = await HelpdeskRepository.findAllByTournamentIdForRequester({
		tournamentId,
		userId: requester.id,
		tournamentTeamId: team?.id ?? null,
	});

	return {
		type: "REQUESTER" as const,
		canPost: !tournament.ctx.isFinalized,
		posts: posts.map((post) => ({
			...post,
			status: HelpdeskPost.statusOf(post),
		})),
	};
};
