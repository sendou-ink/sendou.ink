import { NZAP_TEST_ID } from "~/db/seed/constants";
import { expect, impersonate, test } from "./helpers/playwright";
import {
	createTeams,
	startedTournamentTimes,
	teamSeeds,
} from "./helpers/tournament";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentSeedsPage } from "./pages/tournament/tournament-seeds-page";

const TEAMS_PER_DIVISION = 3;

test.describe("Tournament A/B divisions", () => {
	test("assigns 3A/3B, starts bracket, renders 9 matches across 3 rounds and two standings tables", async ({
		page,
		factories,
	}) => {
		const teamCount = TEAMS_PER_DIVISION * 2;
		const tournament = await factories.TournamentFactory.create(
			{
				authorId: NZAP_TEST_ID,
				startTimes: startedTournamentTimes(),
				mapPickingStyle: "AUTO",
				bracketProgression: [
					{
						type: "round_robin",
						name: "Groups stage",
						requiresCheckIn: false,
						settings: { hasAbDivisions: true, teamsPerGroup: teamCount },
					},
				],
			},
			{ isLeague: true },
		);
		await createTeams(factories, tournament.id, teamSeeds(teamCount));

		await impersonate(page, NZAP_TEST_ID);

		const seeds = new TournamentSeedsPage(page);
		await seeds.goto(tournament.id);

		await seeds.openAbDivisionsDialog();

		await expect(seeds.locators.abDivisionRadioGroups).toHaveCount(teamCount);

		for (let i = 0; i < TEAMS_PER_DIVISION; i++) {
			await seeds.assignAbDivision(i, "A");
		}
		for (let i = TEAMS_PER_DIVISION; i < teamCount; i++) {
			await seeds.assignAbDivision(i, "B");
		}

		await seeds.saveAbDivisions();

		// a one-division league has no divisions page, its brackets page is the one
		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await brackets.finalize();

		await expect(brackets.locators.bracketsViewer).toBeVisible();

		await expect(brackets.locators.matches).toHaveCount(
			TEAMS_PER_DIVISION * TEAMS_PER_DIVISION,
		);

		for (
			let roundNumber = 1;
			roundNumber <= TEAMS_PER_DIVISION;
			roundNumber++
		) {
			await expect(brackets.roundLabel(roundNumber).first()).toBeVisible();
		}

		await expect(brackets.locators.rrStandingsTables).toHaveCount(2);
	});
});
