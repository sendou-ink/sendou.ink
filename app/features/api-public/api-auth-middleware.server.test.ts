import { beforeEach, describe, expect, test } from "vitest";
import * as ApiTokenFactory from "~/db/seed/factories/ApiTokenFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { ApiTokenType } from "~/features/api/api-types";
import * as Bans from "~/features/ban/core/Bans.server";
import { createRouterContextProvider } from "~/utils/http";
import { invariant } from "~/utils/invariant";
import { apiAuthMiddleware } from "./api-auth-middleware.server";
import { refreshApiTokensCache } from "./api-public-utils.server";

const users = UserFactory.pool();
const allowedUserId = () => users.id(1);
const bannedUserId = () => users.id(2);

const NEXT_RESPONSE_BODY = "next() reached";

const callMiddleware = async (
	token: string,
	{ method = "GET" }: { method?: string } = {},
) => {
	const request = new Request("http://app.com/api/tournament/1/teams", {
		method,
		headers: { Authorization: `Bearer ${token}` },
	});

	const response = await apiAuthMiddleware(
		{
			request,
			url: new URL(request.url),
			params: {},
			pattern: "/api/*",
			context: createRouterContextProvider(),
		},
		async () => new Response(NEXT_RESPONSE_BODY),
	);
	invariant(response, "apiAuthMiddleware returned no response");

	return response;
};

const tokenOf = async (userId: number, type: ApiTokenType = "write") => {
	const { token } = await ApiTokenFactory.create({ userId, type });
	await refreshApiTokensCache();

	return token;
};

describe("apiAuthMiddleware", () => {
	beforeEach(async () => {
		await users.create(2, null, { roles: ["API_ACCESSER"] });
		await UserFactory.grant(bannedUserId(), {
			ban: { banned: 1, bannedReason: null, bannedByUserId: null },
		});
		await Bans.refresh();
	});

	test("lets a token of a user in good standing through", async () => {
		const response = await callMiddleware(await tokenOf(allowedUserId()));

		expect(await response.text()).toBe(NEXT_RESPONSE_BODY);
	});

	test.each(["GET", "POST"])(
		"rejects a banned user's token (%s)",
		async (method) => {
			const response = await callMiddleware(await tokenOf(bannedUserId()), {
				method,
			});

			expect(response.status).toBe(403);
		},
	);

	test.each(["GET", "HEAD"])(
		"lets a read token through for %s",
		async (method) => {
			const response = await callMiddleware(
				await tokenOf(allowedUserId(), "read"),
				{ method },
			);

			expect(await response.text()).toBe(NEXT_RESPONSE_BODY);
		},
	);

	test.each(["POST", "PUT", "PATCH", "DELETE"])(
		"rejects a read token for %s",
		async (method) => {
			const response = await callMiddleware(
				await tokenOf(allowedUserId(), "read"),
				{ method },
			);

			expect(response.status).toBe(403);
		},
	);

	test.each(["POST", "PUT", "PATCH", "DELETE"])(
		"lets a write token through for %s",
		async (method) => {
			const response = await callMiddleware(await tokenOf(allowedUserId()), {
				method,
			});

			expect(await response.text()).toBe(NEXT_RESPONSE_BODY);
		},
	);
});
