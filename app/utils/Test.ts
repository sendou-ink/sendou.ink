import { createRequestEvent, isResponseEnvelope } from "@solidjs/web";
import { provideRequestEvent } from "@solidjs/web/storage";
import { expect } from "vitest";
import { REGULAR_USER_TEST_ID } from "~/db/seed/constants";
import { actAs } from "~/db/seed/core/actAs";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import {
	authSessionStorage,
	SESSION_KEY,
} from "~/features/auth/core/session.server";
import {
	getUserFromRequest,
	userAsyncLocalStorage,
} from "~/features/auth/core/user-context.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import type { Params } from "./http";
import { errorToastMessageOf } from "./toasts.server";

/** User a query, mutation or handler runs as: a pinned seed user or any user id (e.g. one the test created). */
export type TestUser = "admin" | "regular" | number;

/** Runs `fn` with the user as the actor (`actorId()` / `actorIdOrNull()`), for repository tests outside a request. */
export function withUserId<T>(id: number, fn: () => T): T {
	return actAs(id, fn);
}

/** Runs `fn` with no acting user (`actorIdOrNull()` is `null`), like an anonymous visitor's request. */
export function withNoUser<T>(fn: () => T): T {
	return userAsyncLocalStorage.run({ user: undefined }, fn);
}

/**
 * Calls a handler of a resource route (its module's `GET`, `POST`…) as a request of `user` would, with `body` sent as
 * JSON, and returns what it answered with. A `Response` it throws (`notFound()`) is thrown as an error naming the status.
 *
 * @example
 * const response = await callHandler(GET, { user, params: { id: "1" } });
 */
export async function callHandler<T>(
	handler: (args: HandlerArgs) => T,
	{
		user,
		params = {},
		url = "/path",
		body,
	}: {
		user?: TestUser;
		params?: Params;
		/** Path with its search params, built with the route's search params definition. */
		url?: string;
		body?: unknown;
	} = {},
): Promise<Awaited<T>> {
	const request = new Request(new URL(url, "http://app.com"), {
		method: body === undefined ? "GET" : "POST",
		body: body === undefined ? undefined : JSON.stringify(body),
		headers: [
			...(await authHeader(user)),
			["Content-Type", "application/json"],
		],
	});
	const requestUrl = new URL(request.url);
	const { user: userFromRequest } = await getUserFromRequest(
		request,
		requestUrl,
	);

	try {
		return await userAsyncLocalStorage.run({ user: userFromRequest }, () =>
			handler({ request, params, url: requestUrl }),
		);
	} catch (thrown) {
		if (thrown instanceof Response) {
			throw new Error(`Response thrown with status code: ${thrown.status}`, {
				cause: thrown,
			});
		}

		throw thrown;
	}
}

/**
 * Reads a router query of a feature's `api` folder (`read` calls it) as a request of `user` would, outside a router:
 * its server function runs in place. What it throws is thrown on, a redirect (which the query itself only records
 * on the request's response) as a `Response` carrying its `Location`.
 */
export async function readQuery<T>(
	read: () => Promise<T>,
	{
		user,
		url = "/path",
	}: {
		user?: TestUser;
		/** The page the query is read on, which a banned user has to be allowed on. */
		url?: string;
	} = {},
): Promise<T> {
	const request = new Request(new URL(url, "http://app.com"), {
		headers: await authHeader(user),
	});
	const { user: userFromRequest } = await getUserFromRequest(
		request,
		new URL(request.url),
	);

	const event = createRequestEvent(request);
	const value = await userAsyncLocalStorage.run({ user: userFromRequest }, () =>
		provideRequestEvent(event, read),
	);

	const location = event.response.headers.get("Location");
	if (location !== null) {
		throw new Response(null, {
			status: event.response.status,
			headers: { Location: location },
		});
	}

	return value;
}

/**
 * Calls a mutation server function of a feature's `api` folder (`call` calls it) as a request of `user` would,
 * outside a router: it runs in place and its answer is returned as its caller gets it, the value of a `respond()`
 * and a `reload()` or `redirect()` as the `Response` it is.
 */
export async function callMutation<T>(
	call: () => Promise<T>,
	options: MutationCallOptions = {},
): Promise<T> {
	const result = await runMutation(call, options);

	return isResponseEnvelope(result) ? (result.value as T) : result;
}

interface MutationCallOptions {
	user?: TestUser;
	/** The page the mutation is called on, which a banned user has to be allowed on. */
	url?: string;
}

async function runMutation<T>(
	call: () => Promise<T>,
	{ user, url = "/_server" }: MutationCallOptions,
): Promise<T> {
	const request = new Request(new URL(url, "http://app.com"), {
		method: "POST",
		headers: await authHeader(user),
	});
	const { user: userFromRequest } = await getUserFromRequest(
		request,
		new URL(request.url),
	);

	return userAsyncLocalStorage.run({ user: userFromRequest }, () =>
		provideRequestEvent(createRequestEvent(request), call),
	);
}

/**
 * {@link callMutation} for asserting on how a mutation answered: the `Response` of an error toast or a redirect it
 * threw resolves like one it returned, and so does a redirect with a success toast. Anything else it throws still
 * fails the test.
 */
export async function callMutationAnswer<T>(
	call: () => Promise<T>,
	options: MutationCallOptions = {},
): Promise<T | Response> {
	try {
		const result = await runMutation(call, options);
		if (isResponseEnvelope(result) && !result.headers.has("Location")) {
			return result.value as T;
		}

		return result;
	} catch (error) {
		if (error instanceof Response) return error;
		throw error;
	}
}

/** Asserts a mutation answered with an error toast (via `errorToastIfFalsy` etc.), optionally with the given message. */
export function assertResponseErrored(response: unknown, message?: string) {
	const errorMessage = errorToastMessageOf(response);

	expect(errorMessage).not.toBeNull();
	if (message) {
		expect(errorMessage).toContain(message);
	}
}

async function authHeader(user?: TestUser): Promise<[string, string][]> {
	if (user === undefined) return [];

	const session = await authSessionStorage.getSession();

	session.set(SESSION_KEY, testUserId(user));

	return [["Cookie", await authSessionStorage.commitSession(session)]];
}

function testUserId(user: Exclude<TestUser, undefined>): number {
	if (typeof user === "number") return user;

	return user === "admin" ? ADMIN_ID : REGULAR_USER_TEST_ID;
}
