import { subSeconds } from "date-fns";
import { afterEach, describe, expect, test, vi } from "vitest";
import { type LazyRouteModule, page } from "~/glue/route-table";
import type { LoggedInUser } from "~/root-loader.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { renderRoutes } from "~/utils/test-render";
import QReadyPage from "./q.ready";

const readyCheck = vi.hoisted(() => ({
	load: (async () => undefined) as () => Promise<unknown>,
}));

vi.mock("../api/q-queries", async () => {
	const { query } = await import("@solidjs/router");

	return {
		sqReadyCheck: query(() => readyCheck.load(), "sqReadyCheck"),
	};
});
vi.mock("../api/q-mutations", () => ({ confirmReady: async () => {} }));
vi.mock("~/features/chat/chat-hooks", () => ({
	useLiveQueries: () => {},
}));
vi.mock("~/features/events/events-hooks", () => ({
	useEventsTopic: () => {},
}));
vi.mock("../components/GroupLeaver", () => ({ GroupLeaver: () => null }));
vi.mock("../components/GroupCard", () => ({
	GroupCard: () => null,
	HiddenGroupCard: () => null,
}));

const ROUND_TRIP_MS = 50;

afterEach(() => {
	vi.useRealTimers();
});

describe("QReadyPage", () => {
	test("retries an ended countdown the server doesn't consider expired yet every 5 seconds", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });

		// the device clock is ahead: the server keeps returning the ready check
		const expiresAt = dateToDatabaseTimestamp(subSeconds(new Date(), 1));
		const loader = vi.fn(async () => {
			await new Promise((resolve) => setTimeout(resolve, ROUND_TRIP_MS));
			return {
				expiresAt,
				group: { id: 1 },
				readyUserIds: [],
				theirGroup: { memberCount: 4, readyCount: 0 },
			};
		});

		readyCheck.load = loader;

		const rendering = renderRoutes(
			[
				page({
					id: "q-ready-test",
					path: "/",
					pattern: "/",
					module: routeModule(),
					component: QReadyPage,
				}),
			],
			{ user: { id: 1 } as LoggedInUser },
		);
		await vi.advanceTimersByTimeAsync(ROUND_TRIP_MS);
		await rendering;
		// the page renders as soon as the initial load lands, so the first retry may already be under way
		const initialCalls = 1;

		await vi.advanceTimersByTimeAsync(11_000);

		const revalidations = loader.mock.calls.length - initialCalls;
		expect(revalidations).toBe(3);
	});
});

function routeModule(): LazyRouteModule {
	const module = { default: QReadyPage };

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}
