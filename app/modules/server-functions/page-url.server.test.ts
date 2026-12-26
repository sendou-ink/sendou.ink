import { beforeAll, describe, expect, test } from "vitest";
import { ROOT_QUERY_FUNCTIONS } from "~/features/layout/api/root-queries";
import { encodePagePath, PAGE_PATH_HEADER } from "./page-path-header";
import { pageUrlOf } from "./page-url.server";

describe("pageUrlOf", () => {
	beforeAll(() => {
		// the build gives server functions their ids
		for (const { read, key } of ROOT_QUERY_FUNCTIONS) {
			Object.assign(read, { id: `${key}-id` });
		}
	});

	test.each(ROOT_QUERY_FUNCTIONS.map(({ key }) => key))(
		"gives a read of the root query %s the URL of the page it is for",
		async (key) => {
			expect(await pageUrlFor(`/_server/data/${key}-id`)).toBe("/helpdesk?q=1");
		},
	);

	test("gives another function claiming the page the call's own URL", async () => {
		expect(await pageUrlFor("/_server/data/friendsPage-id")).toBe(
			"/_server/data/friendsPage-id",
		);
	});
});

/** The path given for a call of the function made for the helpdesk page. */
async function pageUrlFor(functionPath: string) {
	const url = await pageUrlOf(
		new Request(`http://app.com${functionPath}`, {
			headers: { [PAGE_PATH_HEADER]: encodePagePath("/helpdesk?q=1") },
		}),
	);

	return `${url.pathname}${url.search}`;
}
