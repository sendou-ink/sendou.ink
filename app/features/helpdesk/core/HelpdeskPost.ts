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
export type NewPostBlockReason =
	| "TOO_MANY_OPEN"
	| "TOO_MANY_RECENT"
	| "TOURNAMENT_FINALIZED"
	| "ORG_BANNED";

/** Open while waiting for a handler, assigned once one has it and resolved once it has an outcome. */
export function statusOf(post: {
	resolvedAt: number | null;
	assignedUserId: number | null;
}): HelpdeskPostStatus {
	if (post.resolvedAt !== null) return "RESOLVED";
	if (post.assignedUserId !== null) return "ASSIGNED";

	return "OPEN";
}

/**
 * Why the user may not file a new post on a helpdesk, `null` when they may. `openPostCount` counts their
 * unresolved posts on that helpdesk, `recentPostCount` the posts they filed in the last 24 hours on every
 * helpdesk, resolved ones included. A tournament's helpdesk closes once it is finalized and turns away
 * users its organization banned.
 */
export function newPostBlockReason({
	openPostCount,
	recentPostCount,
	isTournamentFinalized = false,
	isBannedByOrganization = false,
}: {
	openPostCount: number;
	recentPostCount: number;
	isTournamentFinalized?: boolean;
	isBannedByOrganization?: boolean;
}): NewPostBlockReason | null {
	if (isTournamentFinalized) return "TOURNAMENT_FINALIZED";
	if (isBannedByOrganization) return "ORG_BANNED";
	if (openPostCount >= HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE) {
		return "TOO_MANY_OPEN";
	}
	if (recentPostCount >= HELPDESK_POST.MAX_POSTS_PER_DAY) {
		return "TOO_MANY_RECENT";
	}

	return null;
}

/**
 * What a handler can do to the post: take it (also over from another handler) or hand it back while it
 * is unresolved, resolve it, escalate a site post to the admin unless they are the admin, and reopen it
 * once resolved.
 */
export function handlerActionsOf(
	post: {
		tournamentId: number | null;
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
	result.push("RESOLVE");
	if (post.isEscalated) {
		result.push("DEESCALATE");
	} else if (!handler.isAdmin && post.tournamentId === null) {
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
