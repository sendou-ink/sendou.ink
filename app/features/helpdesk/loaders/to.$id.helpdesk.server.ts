import { requireUser } from "~/features/auth/core/user.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import type { LoaderFunctionArgs } from "~/utils/http";
import { notFound } from "~/utils/remix.server";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import * as HelpdeskInbox from "../HelpdeskInbox.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";

export const loader = async ({ params, request, url }: LoaderFunctionArgs) => {
	const { tournament, tournamentId, user } = await tournamentFromParams(
		params,
		{ for: "view" },
	);
	if (!TournamentHelpdesk.settingsOf(tournament.ctx.settings).enabled) {
		notFound();
	}

	if (user && tournament.isOrganizer(user)) {
		const inbox = await HelpdeskInbox.load({
			request,
			url,
			user,
			tournamentId,
		});

		// a finalized tournament's matches can't be reopened, its requests are moot
		const toRequests = tournament.ctx.isFinalized
			? []
			: await TournamentMatchRepository.findAllOpenToRequestsByTournamentId(
					tournamentId,
				);

		return {
			type: "INBOX" as const,
			inbox,
			toRequests: toRequests.map((toRequest) => ({
				...toRequest,
				teamName: tournament.teamById(toRequest.tournamentTeamId)?.name ?? "",
				match:
					TournamentHelpdesk.teamMatchesOf(
						tournament,
						toRequest.tournamentTeamId,
					).find((match) => match.matchId === toRequest.matchId) ?? null,
			})),
			chatRooms: inbox.selectedPost
				? await HelpdeskInbox.chatRoomsOf({
						postId: inbox.selectedPost.post.id,
						user,
						tournamentId,
					})
				: [],
		};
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
