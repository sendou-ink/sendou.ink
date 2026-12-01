/**
 * Rules of helpdesk posts: the status a post is in, whether a user may file a new one, what a handler
 * can do to a post and the order an inbox lists them in.
 */
import * as R from "remeda";
import { isSupporter } from "~/modules/permissions/utils";
import {
	HELPDESK_POST,
	type HelpdeskHandlerAction,
	type HelpdeskPostStatus,
} from "../helpdesk-constants";

/** Why a user can't file a new post on a helpdesk. */
export type NewPostBlockReason = "TOO_MANY_OPEN";

/** Open while waiting for a handler, assigned once one has it and resolved once it has an outcome. */
export function statusOf(post: {
	resolvedAt: number | null;
	assignedUserId: number | null;
}): HelpdeskPostStatus {
	if (post.resolvedAt !== null) return "RESOLVED";
	if (post.assignedUserId !== null) return "ASSIGNED";

	return "OPEN";
}

/** Why the user may not file a new post on a helpdesk, `null` when they may. `openPostCount` counts their unresolved posts on that helpdesk. */
export function newPostBlockReason({
	openPostCount,
}: {
	openPostCount: number;
}): NewPostBlockReason | null {
	if (openPostCount >= HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE) {
		return "TOO_MANY_OPEN";
	}

	return null;
}

/**
 * What a handler can do to the post: take it (also over from another handler) or hand it back while it
 * is unresolved, resolve or decline it, escalate it to the admin unless they are the admin, and reopen it
 * once resolved.
 */
export function handlerActionsOf(
	post: {
		resolvedAt: number | null;
		assignedUserId: number | null;
		isEscalated: number | boolean;
	},
	handler: { id: number; isAdmin: boolean },
): HelpdeskHandlerAction[] {
	if (post.resolvedAt !== null) return ["REOPEN"];

	const result: HelpdeskHandlerAction[] = [];
	if (post.assignedUserId !== handler.id) result.push("ASSIGN_TO_ME");
	if (post.assignedUserId !== null) result.push("UNASSIGN");
	result.push("RESOLVE", "DECLINE");
	if (post.isEscalated) {
		result.push("DEESCALATE");
	} else if (!handler.isAdmin) {
		result.push("ESCALATE");
	}

	return result;
}

/**
 * Orders an inbox's unresolved posts for the viewer, oldest first. The admin gets the posts escalated to
 * them first, then the ones by supporters.
 */
export function sortUnresolvedForViewer<
	T extends {
		id: number;
		createdAt: number;
		isEscalated: number | boolean;
		authorPatronTier: number | null;
	},
>(posts: T[], viewer: { isAdmin: boolean }): T[] {
	const oldestFirst = [
		(post: T) => post.createdAt,
		(post: T) => post.id,
	] as const;

	if (!viewer.isAdmin) return R.sortBy(posts, ...oldestFirst);

	return R.sortBy(
		posts,
		[(post) => Boolean(post.isEscalated), "desc"],
		[(post) => isSupporter({ patronTier: post.authorPatronTier }), "desc"],
		...oldestFirst,
	);
}
