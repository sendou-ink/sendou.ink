import { requireUser } from "~/features/auth/core/user.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { parseParams } from "~/utils/http-errors.server";
import { idObject } from "~/utils/schema";
import * as ChatRoomResolver from "../ChatRoomResolver.server";
import { roomListItems } from "../chat-room-list.server";
import type { ChatRoomListItem } from "../chat-types";

/**
 * One room's list item for a viewer the room list does not cover: an observer
 * (TO/streamer/staff) opening a page's room they do not participate in.
 */
export const GET = async ({
	params,
}: HandlerArgs): Promise<{ room: ChatRoomListItem }> => {
	const user = requireUser();
	const { id: roomId } = parseParams({ params, schema: idObject });

	const room = await ChatRoomResolver.requireRoom(roomId, "VIEW");

	const [item] = await roomListItems([room], user);

	return { room: item };
};
