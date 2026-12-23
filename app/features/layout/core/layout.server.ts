import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import { resolveGlobalStatus } from "~/features/global-status/core/global-status.server";
import {
	EMPTY_SIDEBAR_DATA,
	resolveSidebarData,
} from "~/features/sidebar/core/sidebar.server";
import { GIT_COMMIT } from "~/utils/git-commit";

/**
 * App shell data that goes stale while a page sits open; shared by the `layoutData` query and the route
 * `LayoutDataProvider` polls so they can't drift. Notifications have their own route (`NotificationsProvider`).
 */
export async function resolveLayoutData(user: AuthenticatedUser | undefined) {
	return {
		loggedInUserId: user?.id ?? null,
		sidebar: await resolveSidebarData(user),
		globalStatus: user ? await resolveGlobalStatus(user.id) : null,
		buildCommit: GIT_COMMIT,
	};
}

/** Layout data without a sidebar or status, for a page to still show when {@link resolveLayoutData} fails. */
export function emptyLayoutData(
	user: AuthenticatedUser | undefined,
): Awaited<ReturnType<typeof resolveLayoutData>> {
	return {
		// kept, as the client reloads when the server says it is logged out
		loggedInUserId: user?.id ?? null,
		sidebar: EMPTY_SIDEBAR_DATA,
		globalStatus: null,
		buildCommit: GIT_COMMIT,
	};
}
