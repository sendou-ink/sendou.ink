import { query } from "@solidjs/router";
import * as v from "valibot";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import { redirect } from "~/utils/http";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import { id, idObject } from "~/utils/schema";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as HelpdeskPostDetail from "../HelpdeskPostDetail.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import { helpdeskPostPageOf } from "../helpdesk-urls";

const readHelpdeskPosts = async () => {
	"use server";

	const user = requireUser();
	const posts = await HelpdeskRepository.findAllByAuthorId(user.id);

	return posts.map((post) => ({
		...post,
		status: HelpdeskPost.statusOf(post),
	}));
};

/** The requests the viewer has filed, on every helpdesk. */
export const helpdeskPosts = query(readHelpdeskPosts, "helpdeskPosts");

const readHelpdeskNewPost = async () => {
	"use server";

	const user = requireUser();

	return {
		isBanned: Bans.isBanned(user.id),
		blockReason: HelpdeskPost.newPostBlockReason({
			openPostCount: await HelpdeskRepository.countOpenByAuthorId({
				authorId: user.id,
				tournamentId: null,
			}),
			recentPostCount: await HelpdeskRepository.countRecentByAuthorId(user.id),
		}),
	};
};

/** Whether the viewer can file a request on the site helpdesk, and as a banned user or not. */
export const helpdeskNewPost = query(readHelpdeskNewPost, "helpdeskNewPost");

const readHelpdeskPost = async (postId: string) => {
	"use server";

	const params = parseParams({ params: { id: postId }, schema: idObject });
	const { detail } = notFoundIfNullish(
		await HelpdeskPostDetail.load(params.id, getUser()),
	);
	if (detail.post.tournamentId !== null) {
		throw redirect(helpdeskPostPageOf(detail.post));
	}

	return detail;
};

/** A request of the site helpdesk for who may view it. A tournament's redirects to its page there. */
export const helpdeskPostDetails = query(
	readHelpdeskPost,
	"helpdeskPostDetails",
);

const readHelpdeskPostChatRooms = async (postId: string) => {
	"use server";

	const user = getUser();
	const parsedPostId = v.safeParse(id, postId);
	const loaded = parsedPostId.success
		? await HelpdeskPostDetail.load(parsedPostId.output, user)
		: null;
	if (!loaded || loaded.detail.post.tournamentId !== null) return [];

	return RouteChatRooms.resolve(user, loaded.chatRoomInputs);
};

/** The chat rooms of {@link helpdeskPostDetails}, for the chat. None when there is no such request. */
export const helpdeskPostChatRooms = query(
	readHelpdeskPostChatRooms,
	"helpdeskPostChatRooms",
);

/** The server functions of these queries, which the ban check lets a banned user call. */
export const HELPDESK_QUERY_FUNCTIONS = [
	readHelpdeskPosts,
	readHelpdeskNewPost,
	readHelpdeskPost,
	readHelpdeskPostChatRooms,
];
