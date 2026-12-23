import { createRequestEvent, isResponseEnvelope } from "@solidjs/web";
import { provideRequestEvent } from "@solidjs/web/storage";
import type * as v from "valibot";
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
import { RENDERS_FIELD_ERRORS_KEY } from "~/form/utils";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import type { AnySchema } from "~/utils/schema";
import type { ActionFunctionArgs, LoaderFunctionArgs, Params } from "./http";
import { logger } from "./logger";

/** User a wrapped action/loader runs as: a pinned seed user or any user id (e.g. one the test created). */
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

// XXX: `wrappedAction` and `wrappedLoader` are left for the helpdesk's actions and loaders, delete them with those
/**
 * Wraps an action into a typed function for unit tests: takes the schema's output as args and
 * simulates a request authenticated as the given user.
 *
 * @example
 * const someAction = wrappedAction<typeof someActionSchema>({ action });
 */
export function wrappedAction<T extends AnySchema>({
	action,
	/** submitted as json (via SendouForm) */
	isJsonSubmission = false,
}: {
	action: (args: ActionFunctionArgs) => any;
	isJsonSubmission?: boolean;
}) {
	return async (
		args: v.InferOutput<T>,
		{
			user,
			params = {},
			url = "/path",
		}: {
			user?: TestUser;
			params?: Params<string>;
			/** Path with its search params, built with the route's search params definition. */
			url?: string;
		} = {},
	) => {
		const body = isJsonSubmission
			? JSON.stringify({ ...args, [RENDERS_FIELD_ERRORS_KEY]: true })
			: new URLSearchParams(args as any);
		const request = new Request(new URL(url, "http://app.com"), {
			method: "POST",
			body,
			headers: [
				...(await authHeader(user)),
				[
					"Content-Type",
					isJsonSubmission
						? "application/json"
						: "application/x-www-form-urlencoded",
				],
			],
		});

		const { user: userFromRequest } = await getUserFromRequest(
			request,
			new URL(request.url),
		);

		return userAsyncLocalStorage.run({ user: userFromRequest }, async () => {
			try {
				const response = await action({
					request,
					context: {} as any,
					params,
					pattern: "",
					url: new URL(request.url),
				});

				return response;
			} catch (thrown) {
				// vitest only shows logs for failed tests, so this just adds context
				logger.error("Error in wrappedAction:", thrown);

				if (thrown instanceof Response) {
					if (thrown.status === 302) return thrown;

					throw new Error(
						`Response thrown with status code: ${thrown.status}`,
						{
							cause: thrown,
						},
					);
				}

				throw thrown;
			}
		});
	};
}

/**
 * Reads a router query of a feature's `api` folder (`read` calls it) as a request of `user` would, outside a router:
 * its server function runs in place. What it throws is thrown on, a redirect (which the query itself only records
 * on the request's response) as a `Response` carrying its `Location`.
 */
export async function readQuery<T>(
	read: () => Promise<T>,
	{ user }: { user?: TestUser } = {},
): Promise<T> {
	const request = new Request("http://app.com/path", {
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
	{ user }: { user?: TestUser } = {},
): Promise<T> {
	const request = new Request("http://app.com/_server", {
		method: "POST",
		headers: await authHeader(user),
	});
	const { user: userFromRequest } = await getUserFromRequest(
		request,
		new URL(request.url),
	);

	const result = await userAsyncLocalStorage.run(
		{ user: userFromRequest },
		() => provideRequestEvent(createRequestEvent(request), call),
	);

	return isResponseEnvelope(result) ? (result.value as T) : result;
}

/**
 * {@link callMutation} for asserting on how a mutation answered: the `Response` of an error toast or a redirect it
 * threw resolves like one it returned. Anything else it throws still fails the test.
 */
export async function callMutationAnswer<T>(
	call: () => Promise<T>,
	options: { user?: TestUser } = {},
): Promise<T | Response> {
	try {
		return await callMutation(call, options);
	} catch (error) {
		if (error instanceof Response) return error;
		throw error;
	}
}

export function wrappedLoader<T>({
	loader,
}: {
	loader: (args: LoaderFunctionArgs) => any;
}) {
	return async ({
		user,
		params = {},
		url = "/path",
	}: {
		user?: TestUser;
		params?: Params<string>;
		/** Path with its search params, built with the route's search params definition. */
		url?: string;
	} = {}) => {
		const request = new Request(new URL(url, "http://app.com"), {
			method: "GET",
			headers: [
				...(await authHeader(user)),
				["Content-Type", "application/x-www-form-urlencoded"],
			],
		});

		const { user: userFromRequest } = await getUserFromRequest(
			request,
			new URL(request.url),
		);

		return userAsyncLocalStorage.run({ user: userFromRequest }, async () => {
			try {
				const data = await loader({
					request,
					params,
					context: {} as any,
					pattern: "",
					url: new URL(request.url),
				});

				return data as T;
			} catch (thrown) {
				if (thrown instanceof Response) {
					throw new Error(
						`Response thrown with status code: ${thrown.status}`,
						{
							cause: thrown,
						},
					);
				}

				throw thrown;
			}
		});
	};
}

/** Asserts the response is an error toast redirect (via `errorToastIfFalsy` etc.), optionally with the given message. */
export function assertResponseErrored(response: unknown, message?: string) {
	if (!(response instanceof Response)) {
		throw new Error(`Expected a Response, got: ${response}`);
	}

	const location = response.headers.get("Location") ?? "";
	const errorMessage = new URLSearchParams(location.split("?")[1]).get(
		"__error",
	);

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
