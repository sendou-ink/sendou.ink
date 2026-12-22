import { AsyncLocalStorage } from "node:async_hooks";
import * as BannedAccess from "~/features/ban/core/BannedAccess";
import * as Bans from "~/features/ban/core/Bans.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { redirect } from "~/utils/http";
import { SUSPENDED_PAGE } from "~/utils/urls";
import {
	authSessionStorage,
	IMPERSONATED_SESSION_KEY,
	SESSION_KEY,
} from "./session.server";

export type AuthenticatedUser = NonNullable<
	Awaited<ReturnType<typeof UserRepository.findLeanById>>
>;

interface UserContext {
	user: AuthenticatedUser | undefined;
}

export const userAsyncLocalStorage = new AsyncLocalStorage<UserContext>();

export function getUserContext(): UserContext {
	const context = userAsyncLocalStorage.getStore();
	if (!context) {
		throw new Error("getUserContext called outside of user middleware context");
	}
	return context;
}

// xxx: might become redundant when we have proper remote functions for user data and split
/**
 * Reads the logged in user of the request again: the user middleware read them once, at the request's start. Called
 * by a mutation that changed them (their preferences, say), as the queries refreshed into its response run in the same
 * request and would read the user from before the change.
 */
export async function refreshUser() {
	const context = userAsyncLocalStorage.getStore();
	if (!context?.user) return;

	context.user =
		(await UserRepository.findLeanById(context.user.id)) ?? context.user;
}

/** `staleSessionCookie` is set when the session points at a user that no longer exists (e.g. merged away by an account migration) and clears it. */
export async function getUserFromRequest(
	request: Request,
	url: URL,
): Promise<{
	user: AuthenticatedUser | undefined;
	staleSessionCookie?: string;
}> {
	const session = await authSessionStorage.getSession(
		request.headers.get("Cookie"),
	);

	const impersonatedUserId = session.get(IMPERSONATED_SESSION_KEY);
	const userId = impersonatedUserId ?? session.get(SESSION_KEY);

	if (!userId) return { user: undefined };

	if (
		Bans.isBanned(userId) &&
		!BannedAccess.isOpenPath(url.pathname, {
			isHelpdeskRevoked: Bans.isHelpdeskRevoked(userId),
		}) &&
		!(await isOwnBanRead(request, url))
	) {
		throw redirect(SUSPENDED_PAGE);
	}

	const user = await UserRepository.findLeanById(userId);
	if (user) return { user };

	if (impersonatedUserId) {
		session.unset(IMPERSONATED_SESSION_KEY);
		return {
			user: undefined,
			staleSessionCookie: await authSessionStorage.commitSession(session),
		};
	}

	return {
		user: undefined,
		staleSessionCookie: await authSessionStorage.destroySession(session),
	};
}

/**
 * The one query a banned user may call: what `/suspended` shows. Only as a GET, since a POST can ask for the queries of
 * another page in its answer (single-flight). Imported here as the query's module needs the session.
 */
async function isOwnBanRead(request: Request, url: URL) {
	if (request.method !== "GET") return false;

	const functionId = url.pathname.match(/^\/_server\/data\/([^/]+)$/)?.[1];
	if (!functionId) return false;

	const { OWN_BAN_FUNCTION_ID } = await import(
		"~/features/ban/api/suspended-queries"
	);

	return decodeURIComponent(functionId) === OWN_BAN_FUNCTION_ID;
}
