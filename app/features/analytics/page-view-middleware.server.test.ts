import { beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { userAsyncLocalStorage } from "~/features/auth/core/user-context.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { dateToYYYYMMDD } from "~/utils/dates";
import { PAGE_VIEW_HEADER } from "./analytics-constants";
import * as DailyCounters from "./core/DailyCounters.server";
import * as DailyCounterRepository from "./DailyCounterRepository.server";
import { pageViewMiddleware } from "./page-view-middleware.server";

const users = UserFactory.pool();
const viewerId = () => users.id(1);

const BROWSER_UA =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const PATTERN = "/u/:identifier";

describe("pageViewMiddleware", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test.each<{
		why: string;
		headers: Record<string, string>;
		loggedIn: boolean;
		expected: Record<string, number>;
	}>([
		{
			why: "anonymous view",
			headers: { [PAGE_VIEW_HEADER]: "1", "user-agent": BROWSER_UA },
			loggedIn: false,
			expected: { [`page-views:${PATTERN}`]: 1 },
		},
		{
			why: "logged in view",
			headers: { [PAGE_VIEW_HEADER]: "1", "user-agent": BROWSER_UA },
			loggedIn: true,
			expected: {
				[`page-views:${PATTERN}`]: 1,
				[`page-users:${PATTERN}`]: 1,
			},
		},
		{
			why: "bot user agent",
			headers: { [PAGE_VIEW_HEADER]: "1", "user-agent": "Googlebot/2.1" },
			loggedIn: true,
			expected: {},
		},
		{
			why: "no user agent",
			headers: { [PAGE_VIEW_HEADER]: "1" },
			loggedIn: true,
			expected: {},
		},
	])(
		"answers a page view report with 204 and counts it: $why",
		async ({ headers, loggedIn, expected }) => {
			const next = vi.fn(async () => new Response("page"));

			const response = await runMiddleware({
				request: new Request("https://sendou.ink/u/sendou", { headers }),
				loggedIn,
				next,
			});
			await DailyCounters.flush();

			expect(response.status).toBe(204);
			expect(next).not.toHaveBeenCalled();
			expect(
				await DailyCounterRepository.findCountsByDay(
					dateToYYYYMMDD(new Date()),
				),
			).toEqual(expected);
		},
	);

	test.each([
		{
			why: "no page view header",
			request: new Request("https://sendou.ink/u/sendou", {
				headers: { "user-agent": BROWSER_UA },
			}),
		},
		{
			why: "not a GET",
			request: new Request("https://sendou.ink/u/sendou", {
				method: "POST",
				headers: { [PAGE_VIEW_HEADER]: "1", "user-agent": BROWSER_UA },
			}),
		},
	])("passes other requests on uncounted: $why", async ({ request }) => {
		const next = vi.fn(async () => new Response("page"));

		const response = await runMiddleware({ request, loggedIn: true, next });
		await DailyCounters.flush();

		expect(await response.text()).toBe("page");
		expect(next).toHaveBeenCalledOnce();
		expect(
			await DailyCounterRepository.findCountsByDay(dateToYYYYMMDD(new Date())),
		).toEqual({});
	});
});

async function runMiddleware({
	request,
	loggedIn,
	next,
}: {
	request: Request;
	loggedIn: boolean;
	next: () => Promise<Response>;
}) {
	const user = loggedIn
		? await UserRepository.findLeanById(viewerId())
		: undefined;

	return userAsyncLocalStorage.run({ user }, async () => {
		const response = await pageViewMiddleware(
			{ request, pattern: PATTERN } as Parameters<typeof pageViewMiddleware>[0],
			next,
		);
		if (!response) throw new Error("Middleware returned no response");

		return response;
	});
}
