/**
 * Rules of helpdesk posts: the status a post is in and whether a user may file a new one.
 */
import { HELPDESK_POST, type HelpdeskPostStatus } from "../helpdesk-constants";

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
