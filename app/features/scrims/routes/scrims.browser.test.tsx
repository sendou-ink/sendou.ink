import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { renderRoutes } from "~/utils/test-render";
import ScrimsPage from "./scrims";

const mocks = vi.hoisted(() => ({
	filterAnswer: null as Promise<void> | null,
}));

vi.mock("../api/scrim-post-queries", async () => {
	const { query } = await import("@solidjs/router");

	return {
		scrimPosts: query(
			async () => ({
				userCards: {},
				posts: { neutral: [], owned: [], booked: [] },
				teams: [],
				availability: {},
			}),
			"scrimPosts",
		),
		scrimFilters: query(async (filters: Record<string, unknown>) => {
			await mocks.filterAnswer;

			return {
				filters,
				associationFilter: null,
				associationOptions: [],
				canSaveAsDefault: false,
			};
		}, "scrimFilters"),
	};
});
vi.mock("../api/scrim-post-mutations", () => ({
	saveFiltersAsDefault: async () => {},
}));
vi.mock("~/features/events/events-hooks", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/features/events/events-hooks")>()),
	useEventsTopic: () => {},
}));

afterEach(() => {
	mocks.filterAnswer = null;
});

describe("time filter", () => {
	test("keeps an edit made while the results of the previous one load", async () => {
		const answer = Promise.withResolvers<void>();
		const screen = await renderScrims(
			"/?weekdayTimes=18:00-22:00&useDefaults=false",
		);
		await screen.getByRole("button", { name: /18:00–22:00/ }).click();
		mocks.filterAnswer = answer.promise;

		await userEvent.fill(screen.getByLabelText("Start"), "19:30");
		await userEvent.fill(screen.getByLabelText("End"), "23:30");
		answer.resolve();

		await expect
			.element(screen.getByRole("button", { name: /19:30–23:30/ }))
			.toBeVisible();
	});
});

const renderScrims = (path: string) =>
	renderRoutes([{ path: "/", component: () => <ScrimsPage /> }], {
		path,
		user: { id: 1, roles: [] } as unknown as LoggedInUser,
	});
