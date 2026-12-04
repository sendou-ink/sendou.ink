import { type LoaderFunctionArgs, redirect } from "react-router";
import { getUser } from "~/features/auth/core/user.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import { notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import * as HelpdeskPostDetail from "../HelpdeskPostDetail.server";
import { helpdeskPostPageOf } from "../helpdesk-urls";

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const user = getUser();
	const { id } = parseParams({ params, schema: idObject });

	const { detail, chatRoomInputs } = notFoundIfNullish(
		await HelpdeskPostDetail.load(id, user),
	);
	if (detail.post.tournamentId !== null) {
		throw redirect(helpdeskPostPageOf(detail.post));
	}

	return {
		...detail,
		chatRooms: await RouteChatRooms.resolve(user, chatRoomInputs),
	};
};
