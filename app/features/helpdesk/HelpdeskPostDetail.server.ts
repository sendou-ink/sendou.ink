/**
 * A helpdesk post as its page shows it: the post with its facts, its conversation's rooms and, for a
 * handler, what they can do to it. Both the post's own page and the inbox's detail beside the list show it.
 */
import type { RouteChatRoomInput } from "~/features/chat/chat-types";
import type { Role } from "~/modules/permissions/types";
import { hasPermission, isAdmin } from "~/modules/permissions/utils";
import * as HelpdeskCategory from "./core/HelpdeskCategory";
import * as HelpdeskPost from "./core/HelpdeskPost";
import * as HelpdeskOneClick from "./HelpdeskOneClick.server";
import * as HelpdeskRepository from "./HelpdeskRepository.server";

export type HelpdeskPostDetailData = NonNullable<
	Awaited<ReturnType<typeof load>>
>["detail"];

/**
 * The post for the user, with the chat rooms the page embeds (pass them to `RouteChatRooms.resolve`).
 * `null` when there is no such post or the user may not view it.
 */
export async function load(
	postId: number,
	user: { id: number; roles: Role[] } | undefined,
) {
	const post = await HelpdeskRepository.findById(postId);
	if (!post || !hasPermission(post, "VIEW", user)) return null;

	const { fields, chatRoomId, internalChatRoomId, ...rest } = post;
	const canHandle = hasPermission(post, "HANDLE", user);

	const chatRoomInputs: RouteChatRoomInput[] = [];
	if (chatRoomId !== null) {
		chatRoomInputs.push({
			roomId: chatRoomId,
			autoOpen: false,
			embedded: true,
		});
	}
	if (canHandle && internalChatRoomId !== null) {
		chatRoomInputs.push({
			roomId: internalChatRoomId,
			autoOpen: false,
			embedded: true,
		});
	}

	return {
		detail: {
			post: {
				...rest,
				isEscalated: canHandle && Boolean(post.isEscalated),
				status: HelpdeskPost.statusOf(post),
			},
			facts: HelpdeskCategory.factsOf(post.category, fields),
			users: await HelpdeskRepository.findAllUsersByIds(
				HelpdeskCategory.userIdsOf(post.category, fields),
			),
			threadRoomId: chatRoomId,
			notesRoomId: canHandle ? internalChatRoomId : null,
			oneClickAction:
				canHandle && user ? HelpdeskOneClick.actionFor(post, user) : null,
			handlerActions:
				canHandle && user
					? HelpdeskPost.handlerActionsOf(post, {
							id: user.id,
							isAdmin: isAdmin(user),
						})
					: [],
		},
		chatRoomInputs,
	};
}
