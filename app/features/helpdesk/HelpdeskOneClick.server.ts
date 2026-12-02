/**
 * One-click actions of helpdesk posts: what a handler does for the requester in one press (grant the
 * role, update the friend code, link the player). Each needs the same global role
 * as the same action in `/admin`. Resolving the post afterwards is up to the caller.
 */
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import { requireUser } from "~/features/auth/core/user.server";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { requireRole } from "~/modules/permissions/guards.server";
import type { Role } from "~/modules/permissions/types";
import { errorToastIfFalsy } from "~/utils/remix.server";
import { normalizeFriendCode } from "~/utils/schema";
import * as HelpdeskCategory from "./core/HelpdeskCategory";
import type {
	HelpdeskCategory as HelpdeskCategoryType,
	HelpdeskOneClickAction,
	HelpdeskPostFields,
} from "./helpdesk-constants";

interface OneClickPost {
	id: number;
	authorId: number;
	category: HelpdeskCategoryType;
	fields: HelpdeskPostFields;
}

interface OneClickDefinition {
	/** Global role needed to run it, as for the same action in `/admin`. */
	role: Role;
	execute: (post: OneClickPost) => Promise<void>;
}

const ACTIONS: Record<HelpdeskOneClickAction, OneClickDefinition> = {
	GRANT_ARTIST: {
		role: "STAFF",
		execute: async (post) => {
			await AdminRepository.makeArtistByUserId(post.authorId);
		},
	},
	GRANT_VIDEO_ADDER: {
		role: "STAFF",
		execute: async (post) => {
			await AdminRepository.makeVideoAdderByUserId(post.authorId);
		},
	},
	UPDATE_FRIEND_CODE: {
		role: "STAFF",
		execute: async (post) => {
			await UserRepository.insertFriendCode({
				friendCode: normalizeFriendCode(String(post.fields.friendCode)),
				submitterUserId: requireUser().id,
				userId: post.authorId,
			});
		},
	},
	LINK_PLAYER: {
		role: "STAFF",
		execute: async (post) => {
			const playerId = Number(post.fields.playerId);
			errorToastIfFalsy(
				await XRankPlacementRepository.findPlacementsByPlayerId(playerId),
				"No X Rank player with this id",
			);

			await AdminRepository.linkUserAndPlayer({
				userId: post.authorId,
				playerId,
			});
		},
	},
};

/**
 * The one-click action the handler can run on the post, `null` when its category has none, it is
 * resolved or the handler lacks the role the action needs.
 */
export function actionFor(
	post: OneClickPost & { resolvedAt: number | null },
	handler: { roles: Role[] },
): HelpdeskOneClickAction | null {
	if (post.resolvedAt !== null) return null;

	const action = HelpdeskCategory.oneClickActionOf(post.category, post.fields);
	if (!action || !handler.roles.includes(ACTIONS[action].role)) return null;

	return action;
}

/** Runs the post's one-click action as the current user. */
export async function run(post: OneClickPost) {
	const action = HelpdeskCategory.oneClickActionOf(post.category, post.fields);
	errorToastIfFalsy(action, "This request has no one-click action");
	requireRole(ACTIONS[action].role);

	await ACTIONS[action].execute(post);
}
