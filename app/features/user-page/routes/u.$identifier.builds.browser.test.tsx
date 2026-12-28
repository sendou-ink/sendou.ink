import { Loading } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import type { UserPageLayoutData } from "../api/user-page-queries";
import { UserPageLayoutContext } from "../user-page-hooks";
import UserBuildsPage from "./u.$identifier.builds";

const SPLOOSH_O_MATIC_ID = 0;
const BUILD_COUNTS = {
	total: 5,
	public: 4,
	private: 1,
	byWeaponId: { [SPLOOSH_O_MATIC_ID]: 2, 40: 3 },
};

vi.mock("../api/user-build-queries", () => ({
	userBuilds: async (
		_identifier: string,
		filters: { weapon: number | null },
	) => {
		await new Promise((resolve) => setTimeout(resolve, 20));

		return {
			buildSorting: null,
			builds: [],
			filteredBuildsCount: filters.weapon === null ? 5 : 2,
			currentPage: 1,
			pagesCount: 1,
			counts: structuredClone(BUILD_COUNTS),
		};
	},
}));
vi.mock("../api/user-build-mutations", () => ({
	deleteBuild: vi.fn(),
	updateBuildSorting: vi.fn(),
}));

const LAYOUT_DATA = {
	user: { id: 1, username: "user", customUrl: null },
} as unknown as UserPageLayoutData;

afterEach(() => {
	window.history.replaceState(null, "", window.location.pathname);
});

describe("UserBuildsPage", () => {
	test("filters the builds of a user with private builds", async () => {
		const screen = await render(
			() => (
				<UserBuildsPage
					params={{ identifier: "user" }}
					location={{} as never}
					data={undefined}
				/>
			),
			{
				history: "browser",
				user: { id: 1 } as LoggedInUser,
				wrapper: (props) => (
					<UserPageLayoutContext value={() => LAYOUT_DATA}>
						{/* wide enough for the filters to show next to the builds */}
						<div style={{ width: "1000px" }}>
							<Loading>{props.children}</Loading>
						</div>
					</UserPageLayoutContext>
				),
			},
		);

		await screen
			.getByRole("radio", { name: /^Sploosh-o-matic/ })
			.click({ force: true });

		await expect
			.element(screen.getByTestId("filtered-results-text"))
			.toHaveTextContent("2 builds");
		expect(new URLSearchParams(window.location.search).get("weapon")).toBe(
			String(SPLOOSH_O_MATIC_ID),
		);
	});
});
