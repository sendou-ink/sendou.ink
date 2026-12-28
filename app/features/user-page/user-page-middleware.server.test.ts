import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { userPageRedirectMiddleware } from "./user-page-middleware.server";

const users = UserFactory.pool();
const targetId = () => users.id(1);

describe("userPageRedirectMiddleware", () => {
	beforeEach(async () => {
		await users.create(1);
		await UserFactory.updateProfile(targetId(), { customUrl: "custom" });
	});

	const locationOf = async (identifier: string, path: string) => {
		const response = await userPageRedirectMiddleware(
			{
				request: new Request(new URL(path, "https://sendou.ink")),
			} as StartRequestEvent,
			async () => new Response("page"),
			{ params: { identifier } },
		);

		return response.headers.get("Location");
	};

	test("redirects a page opened by id to the user's custom URL", async () => {
		const id = String(targetId());

		expect(await locationOf(id, `/u/${id}/builds?page=2`)).toBe(
			"/u/custom/builds?page=2",
		);
	});

	test.each([
		{ why: "the user's preferred URL", identifier: "custom" },
		{ why: "an unknown user, for the page's 404", identifier: "999" },
	])("renders the page of $why", async ({ identifier }) => {
		expect(await locationOf(identifier, `/u/${identifier}`)).toBeNull();
	});
});
