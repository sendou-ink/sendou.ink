import { AsyncLocalStorage } from "node:async_hooks";
import * as BannedAccess from "~/features/ban/core/BannedAccess";
import * as Bans from "~/features/ban/core/Bans.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { calledServerFunctionId } from "~/modules/server-functions/called-function";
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

/**
 * Reads the logged in user of the request again: the user middleware read them once, at the request's start. Called
 * before the queries refreshed into a mutation's response run, as they run in the same request and would read the user
 * from before the mutation changed them (their preferences, say).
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
		!(await isCallOpenToBanned(request, url, {
			isHelpdeskRevoked: Bans.isHelpdeskRevoked(userId),
		}))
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
 * Whether the request calls a server function a banned user may: the query of what `/suspended` shows and, unless
 * staff revoked it, those the pages of the site helpdesk call. Imported here as their modules need the session.
 */
async function isCallOpenToBanned(
	request: Request,
	url: URL,
	{ isHelpdeskRevoked }: { isHelpdeskRevoked: boolean },
) {
	const functionId = calledServerFunctionId(url);
	if (!functionId) return false;

	const { bannedAccessFunctionIds } = await import(
		"~/features/ban/core/banned-access-functions.server"
	);

	return bannedAccessFunctionIds({
		// a query is only called as a GET, a mutation as a POST
		type: request.method === "GET" ? "QUERY" : "MUTATION",
		isHelpdeskRevoked,
	}).includes(functionId);
}
