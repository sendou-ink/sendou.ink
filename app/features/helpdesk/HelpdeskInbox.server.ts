/**
 * A helpdesk's inbox for its handlers: the posts of one status tab with their unread counts, the count
 * of each tab and the post shown beside the list, plus the live channel that keeps it fresh.
 */
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import type { Role } from "~/modules/permissions/types";
import { isAdmin, isSupporter } from "~/modules/permissions/utils";
import { paginate } from "~/utils/remix.server";
import * as HelpdeskPost from "./core/HelpdeskPost";
import * as HelpdeskPostDetail from "./HelpdeskPostDetail.server";
import * as HelpdeskRepository from "./HelpdeskRepository.server";
import {
	SITE_HELPDESK_INBOX_CHANNEL,
	tournamentHelpdeskInboxChannel,
} from "./helpdesk-constants";
import { helpdeskInboxSearchParams } from "./helpdesk-search-params";

/**
 * A helpdesk's inbox for the handler, the site's when `tournamentId` is `null`, filtered by the request's
 * search params (see `helpdeskInboxSearchParams`). The Resolved tab comes a page at a time, a page past its
 * last redirecting to the last. The selected post is the first listed one until another is picked.
 */
export async function load({
	request,
	user,
	tournamentId,
}: {
	request: Request;
	user: { id: number; roles: Role[] };
	tournamentId: number | null;
}) {
	const {
		status,
		category,
		page,
		post: selectedPostId,
	} = helpdeskInboxSearchParams.parse(request);

	const counts = await HelpdeskRepository.countAllForInboxByStatus({
		tournamentId,
		category,
	});
	const pagination =
		status === "RESOLVED"
			? paginate({
					url: new URL(request.url),
					page,
					pageSize: HelpdeskRepository.INBOX_RESOLVED_PAGE_SIZE,
					totalCount: counts.RESOLVED,
				})
			: { currentPage: 1, pagesCount: 1 };

	const rows = await HelpdeskRepository.findAllForInbox({
		tournamentId,
		status,
		category,
		page: pagination.currentPage,
	});
	// escalations and supporters' priority are the site helpdesk's, for the admin
	const isSiteAdmin = tournamentId === null && isAdmin(user);
	const posts =
		status === "RESOLVED"
			? rows
			: HelpdeskPost.sortUnresolvedForViewer(rows, { isAdmin: isSiteAdmin });

	const unreadCountByRoomId = new Map(
		(
			await ChatRepository.findMessageStatsByRoomIds(
				user.id,
				posts.flatMap((post) =>
					[post.chatRoomId, post.internalChatRoomId].filter(
						(roomId) => roomId !== null,
					),
				),
			)
		).map((stats) => [stats.roomId, stats.unreadCount]),
	);
	const unreadCountOf = (roomId: number | null) =>
		roomId === null ? 0 : (unreadCountByRoomId.get(roomId) ?? 0);

	const shownPostId = selectedPostId ?? posts.at(0)?.id;
	const selected = shownPostId
		? await HelpdeskPostDetail.load(shownPostId, user)
		: null;
	// a post of another helpdesk picked by its id isn't this inbox's to show
	const selectedOfInbox =
		selected?.detail.post.tournamentId === tournamentId ? selected : null;

	return {
		/** The status tab the posts are of, behind the search params while a new tab loads. */
		status,
		/** The category the posts are filtered by. */
		category,
		posts: posts.map(
			({ chatRoomId, internalChatRoomId, authorPatronTier, ...post }) => ({
				...post,
				/** Only told to the admin, who gets supporters' posts first. */
				isBySupporter:
					isSiteAdmin && isSupporter({ patronTier: authorPatronTier }),
				status: HelpdeskPost.statusOf(post),
				isEscalated: Boolean(post.isEscalated),
				unreadCount:
					unreadCountOf(chatRoomId) + unreadCountOf(internalChatRoomId),
			}),
		),
		counts,
		...pagination,
		/** Every open post, whatever the category filter. */
		openCount: category
			? (
					await HelpdeskRepository.countAllForInboxByStatus({
						tournamentId,
						category: null,
					})
				).OPEN
			: counts.OPEN,
		selectedPost: selectedOfInbox?.detail ?? null,
		chatRooms: await RouteChatRooms.resolve(
			user,
			selectedOfInbox?.chatRoomInputs ?? [],
		),
	};
}

/**
 * How many requests of a tournament's helpdesk wait for a handler: its open posts and, until it is
 * finalized, the TO requests of its matches. What the inbox's Open tab counts with no category picked.
 */
export async function waitingCountOfTournament(tournament: {
	id: number;
	isFinalized: boolean;
}) {
	const { OPEN: openPostCount } =
		await HelpdeskRepository.countAllForInboxByStatus({
			tournamentId: tournament.id,
			category: null,
		});
	// a finalized tournament's matches can't be reopened, its requests are moot
	const toRequests = tournament.isFinalized
		? []
		: await TournamentMatchRepository.findAllOpenToRequestsByTournamentId(
				tournament.id,
			);

	return openPostCount + toRequests.length;
}

/** Has the inbox of the post's helpdesk refetched for the handlers who have it open. */
export function notifyChanged(post: { tournamentId: number | null }) {
	ChatSystemMessage.send({ channel: inboxChannelOf(post.tournamentId) });
}

/** Channel of a helpdesk's inbox, the site's when `tournamentId` is `null`. */
function inboxChannelOf(tournamentId: number | null) {
	return tournamentId === null
		? SITE_HELPDESK_INBOX_CHANNEL
		: tournamentHelpdeskInboxChannel(tournamentId);
}
