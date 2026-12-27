import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import EditTeamPage from "./t.$customUrl.edit";

const mockFetcherSubmit = vi.fn();

vi.mock("react-router", async () => {
	const actual = await vi.importActual("react-router");
	return {
		...actual,
		useFetcher: () => ({ state: "idle", submit: mockFetcherSubmit }),
	};
});
vi.mock("../actions/t.$customUrl.edit.server", () => ({ action: vi.fn() }));
vi.mock("../loaders/t.$customUrl.edit.server", () => ({ loader: vi.fn() }));
vi.mock("../components/TeamGoBackButton", () => ({
	TeamGoBackButton: () => null,
}));

const LOADER_DATA = {
	team: { id: 1, name: "Alliance Rogue", customUrl: "alliance-rogue" },
	customTheme: null,
	canAddCustomizedColors: false,
};

describe("EditTeamPage", () => {
	test("refreshes the root loader when saving, as the menus link to the team by its name", async () => {
		const router = createMemoryRouter(
			[{ path: "/", element: <EditTeamPage />, loader: () => LOADER_DATA }],
			{ hydrationData: { loaderData: { "0": LOADER_DATA } } },
		);

		const screen = await render(<RouterProvider router={router} />);
		await screen.getByLabelText("Name").fill("Chimera");
		await screen.getByTestId("edit-team-submit-button").click();

		await expect
			.poll(() => mockFetcherSubmit.mock.lastCall?.[0])
			.toMatchObject({ name: "Chimera", revalidateRoot: true });
	});
});
