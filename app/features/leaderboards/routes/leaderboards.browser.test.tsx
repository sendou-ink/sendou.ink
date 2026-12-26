import { Loading } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import { leaderboardsSearchParams } from "../leaderboards-search-params";
import LeaderboardsPage from "./leaderboards";

const mocks = vi.hoisted(() => ({
	user: undefined as { id: number; roles: Array<string> } | undefined,
	leaderboard: {} as Record<string, unknown> | Promise<Record<string, unknown>>,
	ownLeaderboardEntry: vi.fn(async () => null),
}));

vi.mock("../api/leaderboard-queries", () => ({
	leaderboard: async () => mocks.leaderboard,
	ownLeaderboardEntry: mocks.ownLeaderboardEntry,
}));
vi.mock("../api/leaderboard-mutations", () => ({
	skipTeam: async () => {},
	unskipTeam: async () => {},
}));

const userLeaderboardData = {
	userLeaderboard: [],
	teamLeaderboard: null,
	xpLeaderboard: null,
	season: 9,
};

const xpLeaderboardData = {
	userLeaderboard: null,
	teamLeaderboard: null,
	xpLeaderboard: [],
	season: 9,
};

const teamEntry = ({
	entryId,
	username,
	isSkipped,
	placementRank,
	hasEnoughSets = true,
}: {
	entryId: number;
	username: string;
	isSkipped: boolean;
	placementRank: number | null;
	hasEnoughSets?: boolean;
}) => ({
	entryId,
	identifier: `${entryId}-2-3-4`,
	ordinal: 25,
	power: 1500,
	isSkipped,
	userIdsWithoutEnoughSets: hasEnoughSets ? [] : [entryId],
	placementRank,
	members: [{ id: entryId, username, customUrl: null }],
	team: undefined,
});

const teamLeaderboardData = {
	userLeaderboard: null,
	teamLeaderboard: [
		teamEntry({
			entryId: 1,
			username: "skipped_team_player",
			isSkipped: true,
			placementRank: null,
		}),
		teamEntry({
			entryId: 2,
			username: "placing_team_player",
			isSkipped: false,
			placementRank: 1,
		}),
	],
	xpLeaderboard: null,
	season: 9,
};

async function renderPage(leaderboard: Record<string, unknown>) {
	mocks.leaderboard = leaderboard;

	const screen = await render(() => <LeaderboardsPage />, {
		history: "browser",
		user: mocks.user as LoggedInUser | undefined,
		wrapper: (props) => <Loading>{props.children}</Loading>,
	});
	// the app's flex body would otherwise size the render container to its
	// content, laying the page out too narrow for its elements to be clickable
	screen.container.style.width = "100%";

	return screen;
}

afterEach(() => {
	window.history.replaceState(null, "", window.location.pathname);
	mocks.user = undefined;
	mocks.ownLeaderboardEntry.mockClear();
});

const showLeaderboard = (
	params: Parameters<typeof leaderboardsSearchParams.href>[1],
) =>
	window.history.replaceState(
		null,
		"",
		leaderboardsSearchParams.href(window.location.pathname, params),
	);

const showTeamLeaderboard = () => showLeaderboard({ type: "TEAM", season: 9 });

const currentSearchParams = () => new URLSearchParams(window.location.search);

describe("LeaderboardsPage", () => {
	test("tab navigation shows the selected XP leaderboard instead of the default SP leaderboard", async () => {
		showLeaderboard({ type: "XP-ALL", season: null });

		const screen = await renderPage(xpLeaderboardData);

		const xpTab = screen.getByRole("tab", { name: "X Battle" });
		await expect.element(xpTab).toHaveAttribute("aria-selected", "true");
	});

	test("clears the season when moving to the X Battle tab", async () => {
		showLeaderboard({ type: "USER", season: 9 });

		const screen = await renderPage(userLeaderboardData);
		await screen.getByRole("tab", { name: "X Battle" }).click();

		await expect.poll(() => currentSearchParams().get("type")).toBe("XP-ALL");
		expect(currentSearchParams().get("season")).toBeNull();
	});

	test("keeps the season when moving to the teams tab", async () => {
		showLeaderboard({ type: "USER", season: 9 });

		const screen = await renderPage(userLeaderboardData);
		await screen.getByRole("tab", { name: "Teams" }).click();

		await expect.poll(() => currentSearchParams().get("type")).toBe("TEAM");
		expect(currentSearchParams().get("season")).toBe("9");
	});

	test("shows a tab as picked while its leaderboard is loading", async () => {
		showLeaderboard({ type: "USER", season: 9 });

		const screen = await renderPage(userLeaderboardData);
		const teamsTab = screen.getByRole("tab", { name: "Teams" });
		await expect.element(teamsTab).toBeVisible();
		mocks.leaderboard = new Promise(() => {});
		await teamsTab.click();

		await expect.element(teamsTab).toHaveAttribute("aria-selected", "true");
	});

	test("reads the viewer's own entry only for the leaderboard of all players", async () => {
		showLeaderboard({ type: "USER", season: 9 });

		const screen = await renderPage(userLeaderboardData);
		await screen.getByText("Shooters").click();
		await expect
			.poll(() => currentSearchParams().get("type"))
			.toBe("USER-SHOOTERS");

		expect(mocks.ownLeaderboardEntry.mock.calls).toEqual([[9]]);
	});

	test("switches the team leaderboard to all rosters from the scope chips", async () => {
		showTeamLeaderboard();

		const screen = await renderPage(teamLeaderboardData);
		await screen.getByText("All rosters").click();

		await expect.poll(() => currentSearchParams().get("type")).toBe("TEAM-ALL");
		expect(currentSearchParams().get("season")).toBe("9");
	});

	test("preselects the weapon of a weapon XP leaderboard", async () => {
		showLeaderboard({ type: "XP-WEAPON-40", season: null });

		const screen = await renderPage(xpLeaderboardData);

		await expect
			.element(screen.getByTestId("weapon-select"))
			.toHaveTextContent("Splattershot");
	});

	test("falls back to all X Battle when the weapon is cleared", async () => {
		showLeaderboard({ type: "XP-WEAPON-40", season: null });

		const screen = await renderPage(xpLeaderboardData);
		await screen.getByRole("button", { name: "Clear" }).click();

		await expect.poll(() => currentSearchParams().get("type")).toBe("XP-ALL");
	});

	test("crosses out the players of a skipped team", async () => {
		showTeamLeaderboard();

		const screen = await renderPage(teamLeaderboardData);

		const skipped = screen.getByRole("link", { name: "skipped_team_player" });
		await expect.element(skipped).toBeVisible();
		const placing = screen.getByRole("link", { name: "placing_team_player" });

		expect(textDecorationLineOfRow(skipped.element())).toBe("line-through");
		expect(textDecorationLineOfRow(placing.element())).toBe("none");
	});

	test("lists the players of a roster without enough SendouQ sets in its warning", async () => {
		showTeamLeaderboard();

		const screen = await renderPage({
			...teamLeaderboardData,
			teamLeaderboard: [
				teamEntry({
					entryId: 3,
					username: "few_sets_player",
					isSkipped: false,
					placementRank: null,
					hasEnoughSets: false,
				}),
				...teamLeaderboardData.teamLeaderboard,
			],
		});

		const warnings = screen.getByRole("button", {
			name: "Not enough SendouQ sets",
		});
		await expect.element(warnings).toBeVisible();
		expect(warnings.all()).toHaveLength(1);

		await warnings.click();

		await expect
			.element(
				screen.getByText(
					"The following players don't have enough SendouQ sets yet to qualify for the Season Finale:",
				),
			)
			.toBeVisible();
		await expect
			.element(screen.getByRole("listitem").getByText("few_sets_player"))
			.toBeVisible();
	});

	test("hides the skip menu from a user without a staff role", async () => {
		showTeamLeaderboard();

		const screen = await renderPage(teamLeaderboardData);
		await expect
			.element(screen.getByRole("link", { name: "placing_team_player" }))
			.toBeVisible();

		expect(screen.getByRole("button", { name: "Actions" }).all()).toHaveLength(
			0,
		);
	});

	test("hides the skip menu from staff on the all rosters leaderboard", async () => {
		showLeaderboard({ type: "TEAM-ALL", season: 9 });
		mocks.user = { id: 1, roles: ["STAFF"] };

		const screen = await renderPage(teamLeaderboardData);
		await expect
			.element(screen.getByRole("link", { name: "placing_team_player" }))
			.toBeVisible();

		expect(screen.getByRole("button", { name: "Actions" }).all()).toHaveLength(
			0,
		);
	});

	test("offers staff the actions of every team", async () => {
		showTeamLeaderboard();
		mocks.user = { id: 1, roles: ["STAFF"] };

		const screen = await renderPage(teamLeaderboardData);
		await expect
			.element(screen.getByRole("link", { name: "placing_team_player" }))
			.toBeVisible();

		expect(screen.getByRole("button", { name: "Actions" }).all()).toHaveLength(
			2,
		);
	});
});

function textDecorationLineOfRow(memberLink: Element) {
	return getComputedStyle(memberLink.parentElement!).textDecorationLine;
}
