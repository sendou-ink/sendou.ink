import { describe, expect, test } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import { TournamentProvider } from "~/features/tournament/tournament-context";
import { testTournament } from "~/features/tournament-bracket/core/tests/test-utils";
import { renderRoutes } from "~/utils/test-render";
import TournamentAdminLayout from "./to.$id.admin";

const ORGANIZER_ID = 1;

describe("TournamentAdminLayout", () => {
	test("asks a logged out viewer to log in", async () => {
		const screen = await renderAdmin(undefined);

		await expect
			.element(screen.getByText("Authentication required"))
			.toBeVisible();
		await expect
			.element(screen.getByTestId("admin-tab-content"))
			.not.toBeInTheDocument();
	});

	test("sends a logged in viewer without rights to the tournament's page", async () => {
		const screen = await renderAdmin({ id: 2 } as LoggedInUser);

		await expect.element(screen.getByTestId("landing-page")).toBeVisible();
	});

	test("shows the tab to an organizer", async () => {
		const screen = await renderAdmin({ id: ORGANIZER_ID } as LoggedInUser);

		await expect.element(screen.getByTestId("admin-tab-content")).toBeVisible();
	});
});

function renderAdmin(user: LoggedInUser | undefined) {
	const tournament = testTournament({ ctx: { id: 1 } });

	return renderRoutes(
		[
			{
				path: "/to/1/admin",
				component: () => (
					<TournamentProvider tournament={tournament}>
						<div style={{ width: "600px" }}>
							<TournamentAdminLayout>
								<p data-testid="admin-tab-content">Teams</p>
							</TournamentAdminLayout>
						</div>
					</TournamentProvider>
				),
			},
			{
				path: "/to/1/*rest",
				component: () => <p data-testid="landing-page">Landing</p>,
			},
		],
		{ path: "/to/1/admin", user },
	);
}
