/**
 * A helpdesk's inbox for its handlers: the posts of one status tab with their unread counts, the count
 * of each tab and the post shown beside the list, plus the live channel that keeps it fresh.
 */
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import type { Role } from "~/modules/permissions/types";
import { isAdmin } from "~/modules/permissions/utils";
import * as HelpdeskPost from "./core/HelpdeskPost";
import * as HelpdeskPostDetail from "./HelpdeskPostDetail.server";
import * as HelpdeskRepository from "./HelpdeskRepository.server";
import { SITE_HELPDESK_INBOX_CHANNEL } from "./helpdesk-constants";
import { helpdeskInboxSearchParams } from "./helpdesk-search-params";

/**
 * The site helpdesk's inbox for the handler, filtered by the request's search params (see
 * `helpdeskInboxSearchParams`). The selected post is the first listed one until another is picked.
 */
export async function load({
	request,
	user,
}: {
	request: Request;
	user: { id: number; roles: Role[] };
}) {
	const {
		status,
		category,
		post: selectedPostId,
	} = helpdeskInboxSearchParams.parse(request);

	const rows = await HelpdeskRepository.findAllForInbox({
		tournamentId: null,
		status,
		category,
	});
	const posts =
		status === "RESOLVED"
			? rows
			: HelpdeskPost.sortUnresolvedForViewer(rows, {
					isAdmin: isAdmin(user),
				});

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

	const counts = await HelpdeskRepository.countAllForInboxByStatus({
		tournamentId: null,
		category,
	});

	const shownPostId = selectedPostId ?? posts.at(0)?.id;
	const selected = shownPostId
		? await HelpdeskPostDetail.load(shownPostId, user)
		: null;

	return {
		posts: posts.map(
			({ chatRoomId, internalChatRoomId, authorPatronTier: _, ...post }) => ({
				...post,
				status: HelpdeskPost.statusOf(post),
				isEscalated: Boolean(post.isEscalated),
				unreadCount:
					unreadCountOf(chatRoomId) + unreadCountOf(internalChatRoomId),
			}),
		),
		counts,
		/** Every open post, whatever the category filter. */
		openCount: category
			? (
					await HelpdeskRepository.countAllForInboxByStatus({
						tournamentId: null,
						category: null,
					})
				).OPEN
			: counts.OPEN,
		selectedPost: selected?.detail ?? null,
		chatRooms: await RouteChatRooms.resolve(
			user,
			selected?.chatRoomInputs ?? [],
		),
	};
}

/** Has the inbox of the post's helpdesk refetched for the handlers who have it open. */
export function notifyChanged(post: { tournamentId: number | null }) {
	if (post.tournamentId !== null) return;

	ChatSystemMessage.send({ channel: SITE_HELPDESK_INBOX_CHANNEL });
}
