import { createSignal, flush } from "solid-js";
import { describe, expect, test } from "vitest";
import {
	TournamentProvider,
	useTournament,
} from "~/features/tournament/tournament-context";
import { testTournament } from "~/features/tournament-bracket/core/tests/test-utils";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { render } from "~/utils/test-render.solid";
import { TournamentNav } from "./TournamentNav";

const DAY_MS = 24 * 60 * 60 * 1000;

const tournamentStartingIn = (ms: number) =>
	testTournament({
		ctx: {
			id: 1,
			startsAt: dateToDatabaseTimestamp(new Date(Date.now() + ms)),
		},
	});

describe("TournamentNav", () => {
	test("shows the register tab while registration is open", async () => {
		const screen = await render(() => (
			<TournamentNav
				tournament={tournamentStartingIn(DAY_MS)}
				streamsCount={0}
			/>
		));

		await expect.element(screen.getByTestId("register-tab")).toBeVisible();
		await expect.element(screen.getByTestId("teams-tab")).toBeVisible();
	});

	test("marks the tab of the current page active", async () => {
		const screen = await render(
			() => (
				<TournamentNav
					tournament={tournamentStartingIn(DAY_MS)}
					streamsCount={0}
				/>
			),
			{ path: "/to/1/teams/5" },
		);

		const teamsTab = screen.getByTestId("teams-tab");
		await expect.element(teamsTab).toBeVisible();
		expect(teamsTab.element().className).toMatch(/linkActive/);
		expect(screen.getByTestId("register-tab").element().className).not.toMatch(
			/linkActive/,
		);
	});

	test("updates its tabs when the tournament is rebuilt", async () => {
		const [tournament, setTournament] = createSignal(
			tournamentStartingIn(DAY_MS),
		);
		const screen = await render(() => (
			<TournamentNav tournament={tournament()} streamsCount={0} />
		));
		await expect.element(screen.getByTestId("register-tab")).toBeVisible();

		setTournament(tournamentStartingIn(-DAY_MS));
		flush();

		await expect
			.element(screen.getByTestId("register-tab"))
			.not.toBeInTheDocument();
	});
});

describe("useTournament", () => {
	test("reads the tournament the provider was last given", async () => {
		const [tournament, setTournament] = createSignal(
			testTournament({ ctx: { id: 1, name: "First" } }),
		);
		const screen = await render(() => (
			<TournamentProvider tournament={tournament()}>
				<TournamentName />
			</TournamentProvider>
		));
		await expect.element(screen.getByTestId("name")).toHaveTextContent("First");

		setTournament(testTournament({ ctx: { id: 1, name: "Second" } }));
		flush();

		await expect
			.element(screen.getByTestId("name"))
			.toHaveTextContent("Second");
	});
});

function TournamentName() {
	const current = useTournament();
	return <span data-testid="name">{current().ctx.name}</span>;
}
