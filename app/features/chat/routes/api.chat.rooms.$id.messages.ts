import type { LoaderFunctionArgs } from "react-router";
import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as HelpdeskThread from "~/features/helpdesk/HelpdeskThread.server";
import * as TournamentMatchToRequest from "~/features/tournament-match/TournamentMatchToRequest.server";
import { defineAction } from "~/form/define-action.server";
import { badRequestIfFalsy, parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import * as ChatMessageSend from "../ChatMessageSend.server";
import * as ChatRepository from "../ChatRepository.server";
import * as ChatRoomResolver from "../ChatRoomResolver.server";
import { messageMaxLength } from "../chat-constants";
import {
	sendChatMessageSchemaOf,
	sendHelpdeskChatMessageSchema,
} from "../chat-schemas";
import { requireSendableCustomImages } from "../custom-chat-image.server";

export const loader = async ({ params }: LoaderFunctionArgs) => {
	requireUser();
	const { id: roomId } = parseParams({ params, schema: idObject });

	await ChatRoomResolver.requireRoom(roomId, "VIEW");

	return { messages: await ChatRepository.findAllMessagesByRoomId(roomId) };
};

export const action = defineAction(
	{
		params: idObject,
		// the longest any room takes, the room's own limit is checked once it is resolved
		body: sendHelpdeskChatMessageSchema,
		onInvalidBody: "badRequest",
	},
	async ({ params: { id: roomId }, body }) => {
		const user = requireUser();

		const room = await ChatRoomResolver.requireRoom(roomId, "POST");
		badRequestIfFalsy(
			v.is(sendChatMessageSchemaOf(messageMaxLength(room.type)), body),
		);
		await requireSendableCustomImages(body.contents);

		const message = await ChatMessageSend.send({
			room,
			userId: user.id,
			contents: body.contents,
			publicId: body.publicId,
		});
		await HelpdeskThread.afterMessage(room, user);
		await TournamentMatchToRequest.afterMessage(room, user);

		return { message };
	},
);
