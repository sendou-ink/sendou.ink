import type { LoaderFunctionArgs } from "react-router";
import { getUser } from "~/features/auth/core/user.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import { hasPermission } from "~/modules/permissions/utils";
import { notFound, notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import * as HelpdeskCategory from "../core/HelpdeskCategory";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as HelpdeskRepository from "../HelpdeskRepository.server";

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const user = getUser();
	const { id } = parseParams({ params, schema: idObject });

	const post = notFoundIfNullish(await HelpdeskRepository.findById(id));
	if (!hasPermission(post, "VIEW", user)) notFound();

	const { fields, chatRoomId, internalChatRoomId, ...rest } = post;
	const facts = HelpdeskCategory.factsOf(post.category, fields);
	const canHandle = hasPermission(post, "HANDLE", user);

	return {
		post: { ...rest, status: HelpdeskPost.statusOf(post) },
		facts,
		users: await HelpdeskRepository.findAllUsersByIds(
			HelpdeskCategory.userIdsOf(post.category, fields),
		),
		threadRoomId: chatRoomId,
		notesRoomId: canHandle ? internalChatRoomId : null,
		chatRooms: await RouteChatRooms.resolve(user, [
			...(chatRoomId !== null
				? [{ roomId: chatRoomId, autoOpen: false, embedded: true }]
				: []),
			...(canHandle && internalChatRoomId !== null
				? [{ roomId: internalChatRoomId, autoOpen: false, embedded: true }]
				: []),
		]),
	};
};
