import type { JSX } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import {
	TournamentLayoutContext,
	TournamentProvider,
} from "~/features/tournament/tournament-context";
import {
	testTournament,
	tournamentCtxTeam,
} from "~/features/tournament-bracket/core/tests/test-utils";
import { render } from "~/utils/test-render";
import {
	BracketsPageMutationsContext,
	useBracketsPageMutations,
} from "../brackets-page-context";
import { BracketMapListDialog } from "./BracketMapListDialog";

const doubleEliminationOf = (teamCount: number) =>
	testTournament({
		ctx: {
			teams: Array.from({ length: teamCount }, (_, idx) =>
				tournamentCtxTeam(idx + 1),
			),
		},
	});

describe("BracketMapListDialog", () => {
	test("keeps the picked maps when a team checks in while it is open", async () => {
		const [tournament, setTournament] = createSignal(doubleEliminationOf(8));
		const screen = await render(() => (
			<TournamentProvider tournament={tournament()}>
				<TournamentLayoutContext
					value={{
						bracketExpanded: () => true,
						setBracketExpanded: vi.fn(),
						friendCodes: () => undefined,
						preparedMaps: () => undefined,
						vods: () => [],
					}}
				>
					<PageMutations>
						<BracketMapListDialog
							close={vi.fn()}
							bracket={tournament().bracketByIdx(0)!}
							bracketIdx={0}
						/>
					</PageMutations>
				</TournamentLayoutContext>
			</TournamentProvider>
		));
		const dialog = screen.getByRole("dialog");
		const roundNames = () =>
			dialog
				.getByRole("heading")
				.elements()
				.map((heading) => heading.textContent);
		await expect.element(dialog.getByText("Grand Finals")).toBeVisible();
		const roundNamesAtOpen = roundNames();

		setTournament(doubleEliminationOf(9));
		flush();

		expect(roundNames()).toEqual(roundNamesAtOpen);
	});
});

function PageMutations(props: { children: JSX.Element }) {
	const pageMutations = useBracketsPageMutations();

	return (
		<BracketsPageMutationsContext value={pageMutations}>
			{props.children}
		</BracketsPageMutationsContext>
	);
}
