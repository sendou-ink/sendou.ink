import { type LoaderFunctionArgs, redirect } from "react-router";
import * as v from "valibot";
import { getUser } from "~/features/auth/core/user.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import { notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import * as HelpdeskPostDetail from "../HelpdeskPostDetail.server";
import { helpdeskPostPageOf } from "../helpdesk-urls";

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const { tournamentId } = await tournamentFromParams(params, { for: "view" });
	const { hid } = parseParams({ params, schema: v.object({ hid: id }) });
	const user = getUser();

	const { detail, chatRoomInputs } = notFoundIfNullish(
		await HelpdeskPostDetail.load(hid, user),
	);
	if (detail.post.tournamentId !== tournamentId) {
		throw redirect(helpdeskPostPageOf(detail.post));
	}

	return {
		...detail,
		chatRooms: await RouteChatRooms.resolve(user, chatRoomInputs),
	};
};
