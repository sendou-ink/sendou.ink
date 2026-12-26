/**
 * A helpdesk's inbox for its handlers: the posts of one status tab with their unread counts, the count
 * of each tab and the post shown beside the list, plus the live channel that keeps it fresh.
 */

import * as R from "remeda";
import * as Bans from "~/features/ban/core/Bans.server";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import type { Role } from "~/modules/permissions/types";
import { isAdmin, isSupporter } from "~/modules/permissions/utils";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import * as SearchParams from "~/modules/search-params/search-params";
import { redirect } from "~/utils/http";
import { paginate } from "~/utils/pagination.server";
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
 * last redirecting to the last.
 *
 * The URL always names the post shown beside the list, so it can be shared as it is: without one it
 * redirects to the first listed post. A link opened afresh whose post isn't in its list any more (another
 * status, category or Resolved page) redirects to the list the post is in now, while the inbox is open a
 * post leaving the list stays shown beside it.
 */
export async function load({
	request,
	url,
	user,
	tournamentId,
}: {
	request: Request;
	/** The URL of the page showing the inbox. */
	url: URL;
	user: { id: number; roles: Role[] };
	tournamentId: number | null;
}) {
	const params = helpdeskInboxSearchParams.parse(url);
	const { status, category, page, post: selectedPostId } = params;

	if (selectedPostId !== null && isDocumentRequest(request)) {
		await redirectToListOfPost({
			url,
			params,
			postId: selectedPostId,
			tournamentId,
		});
	}

	const counts = await HelpdeskRepository.countAllForInboxByStatus({
		tournamentId,
		category,
	});
	const pagination =
		status === "RESOLVED"
			? paginate({
					page,
					pageSize: HelpdeskRepository.INBOX_RESOLVED_PAGE_SIZE,
					totalCount: counts.RESOLVED,
					pageHref: (lastPage) => inboxHref(url, { ...params, page: lastPage }),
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
			: HelpdeskPost.sortUnresolvedForViewer(
					rows.map((row) => ({
						...row,
						isAuthorBannedByStaff: Bans.isBannedByStaff(row.author.id),
					})),
					{ isAdmin: isSiteAdmin },
				).map((post) => R.omit(post, ["isAuthorBannedByStaff"]));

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

	const firstPost = posts.at(0);
	if (selectedPostId === null && firstPost) {
		throw redirect(inboxHref(url, { ...params, post: firstPost.id }));
	}

	const selected = selectedPostId
		? await loadPostOfInbox({ postId: selectedPostId, user, tournamentId })
		: null;

	return {
		/** The status tab the posts are of, behind the search params while a new tab loads. */
		status,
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
		selectedPost: selected?.detail ?? null,
	};
}

/** The chat rooms of the post shown beside the inbox, none when the post isn't the inbox's or the handler's to see. */
export async function chatRoomsOf({
	postId,
	user,
	tournamentId,
}: {
	postId: number;
	user: { id: number; roles: Role[] };
	tournamentId: number | null;
}) {
	const selected = await loadPostOfInbox({ postId, user, tournamentId });

	return RouteChatRooms.resolve(user, selected?.chatRoomInputs ?? []);
}

export async function openCountOfSite() {
	const counts = await HelpdeskRepository.countAllForInboxByStatus({
		tournamentId: null,
		category: null,
	});

	return counts.OPEN;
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

/** The post with its rooms, `null` for one of another helpdesk picked by its id: it isn't this inbox's to show. */
async function loadPostOfInbox({
	postId,
	user,
	tournamentId,
}: {
	postId: number;
	user: { id: number; roles: Role[] };
	tournamentId: number | null;
}) {
	const loaded = await HelpdeskPostDetail.load(postId, user);

	return loaded?.detail.post.tournamentId === tournamentId ? loaded : null;
}

type InboxParams = SearchParamsValues<
	(typeof helpdeskInboxSearchParams)["shape"]
>;

/** Throws a redirect to the list the post is in when it isn't of the shown one. */
async function redirectToListOfPost({
	url,
	params,
	postId,
	tournamentId,
}: {
	url: URL;
	params: InboxParams;
	postId: number;
	tournamentId: number | null;
}) {
	const post = await HelpdeskRepository.findInboxPlacingById(postId);
	if (!post || post.tournamentId !== tournamentId) return;

	const status = HelpdeskPost.statusOf(post);
	const category = params.category === post.category ? params.category : null;
	const page =
		post.resolvedAt === null
			? 1
			: await HelpdeskRepository.findResolvedPageOf({
					post: { ...post, resolvedAt: post.resolvedAt },
					category,
				});

	const isListed =
		status === params.status &&
		category === params.category &&
		(status !== "RESOLVED" || page === params.page);
	if (isListed) return;

	throw redirect(inboxHref(url, { status, category, page, post: postId }));
}

function inboxHref(url: URL, values: InboxParams) {
	const otherSearch = SearchParams.omitFromSearch(
		helpdeskInboxSearchParams.keys,
		url.search,
	);

	return helpdeskInboxSearchParams.href(
		otherSearch ? `${url.pathname}?${otherSearch}` : url.pathname,
		values,
	);
}

/** Channel of a helpdesk's inbox, the site's when `tournamentId` is `null`. */
function inboxChannelOf(tournamentId: number | null) {
	return tournamentId === null
		? SITE_HELPDESK_INBOX_CHANNEL
		: tournamentHelpdeskInboxChannel(tournamentId);
}

/**
 * Whether the request loads a whole page: a link opened from outside, a reload or a typed URL. A
 * client-side navigation's or revalidation's data request is not one. Browsers lacking the
 * `Sec-Fetch-Dest` header count as not.
 */
function isDocumentRequest(request: Request) {
	return request.headers.get("Sec-Fetch-Dest") === "document";
}
