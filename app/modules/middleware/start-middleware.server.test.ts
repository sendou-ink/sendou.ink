import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { beforeAll, describe, expect, test } from "vitest";
import { ROOT_QUERY_FUNCTIONS } from "~/features/layout/api/root-queries";
import {
	encodePagePath,
	PAGE_PATH_HEADER,
} from "~/modules/server-functions/page-path-header";
import { asStartMiddleware } from "./start-middleware.server";

describe("asStartMiddleware", () => {
	beforeAll(() => {
		// the build gives server functions their ids
		for (const { read, key } of ROOT_QUERY_FUNCTIONS) {
			Object.assign(read, { id: `${key}-id` });
		}
	});

	test.each(ROOT_QUERY_FUNCTIONS.map(({ key }) => key))(
		"gives a read of the root query %s the URL of the page it is for",
		async (key) => {
			expect(await urlSeenFor(`/_server/data/${key}-id`)).toBe("/helpdesk?q=1");
		},
	);

	test("gives another function claiming the page the call's own URL", async () => {
		expect(await urlSeenFor("/_server/data/friendsPage-id")).toBe(
			"/_server/data/friendsPage-id",
		);
	});
});

/** The path a middleware sees for a call of the function made for the helpdesk page. */
async function urlSeenFor(functionPath: string) {
	let seen: URL | undefined;
	const middleware = asStartMiddleware(
		({ url }: { url: URL }, next: () => Promise<Response>) => {
			seen = url;
			return next();
		},
	);
	const request = new Request(`http://app.com${functionPath}`, {
		headers: { [PAGE_PATH_HEADER]: encodePagePath("/helpdesk?q=1") },
	});

	await middleware(
		{ request, locals: {} } as unknown as StartRequestEvent,
		async () => new Response(),
	);

	return `${seen?.pathname}${seen?.search}`;
}
