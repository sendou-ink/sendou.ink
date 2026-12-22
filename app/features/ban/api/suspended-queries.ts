import { query } from "@solidjs/router";
import { getRequestEvent } from "@solidjs/web";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import {
	authSessionStorage,
	IMPERSONATED_SESSION_KEY,
	SESSION_KEY,
} from "~/features/auth/core/session.server";
import { redirect } from "~/utils/http";
import type { Nullish } from "~/utils/types";
import * as Bans from "../core/Bans.server";

const readOwnBan = async () => {
	"use server";

	const userId = await getUserIdEvenIfBanned(getRequestEvent()!.request);

	if (!userId || !Bans.isBanned(userId)) throw redirect("/");

	const bannedStatus = (await AdminRepository.findAllBannedUsers()).get(userId);

	if (!bannedStatus) {
		await Bans.refresh();
		throw redirect("/");
	}

	return {
		banned: bannedStatus.banned,
		reason: bannedStatus.bannedReason,
	};
};

/** The viewer's ban, shown on `/suspended`. Someone not banned is sent to the front page. */
export const ownBan = query(readOwnBan, "ownBan");

/** The server function id of {@link ownBan}, which the ban check lets through: a banned user reads it. */
export const OWN_BAN_FUNCTION_ID = (readOwnBan as unknown as { id?: string })
	.id;

async function getUserIdEvenIfBanned(
	request: Request,
): Promise<Nullish<number>> {
	const session = await authSessionStorage.getSession(
		request.headers.get("Cookie"),
	);
	return session.get(IMPERSONATED_SESSION_KEY) ?? session.get(SESSION_KEY);
}
