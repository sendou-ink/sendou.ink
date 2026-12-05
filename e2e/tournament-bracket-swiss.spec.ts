import { ADMIN_ID } from "~/features/admin/admin-constants";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createTeams,
	SWISS_EARLY_ADVANCE_TO_TOP_CUT,
	SWISS_ONLY,
	SWISS_TO_TOP_CUT,
	startedTournamentTimes,
	TO_MAP_POOL,
	teamSeeds,
	upcomingTournamentTimes,
} from "./helpers/tournament";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";

test.describe("Tournament bracket swiss", () => {
	test("swiss tournament with bracket advancing/unadvancing & dropping out a team", async ({
		page,
		factories,
	}) => {
		test.slow();

		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SWISS_TO_TOP_CUT,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(16));

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await brackets.finalize();

		for (const matchId of [1, 2, 3, 4]) {
			const match = await brackets.openMatch(matchId);
			await match.openTab("action");
			await match.reportResult({ mapsToReport: 2 });
			await match.backToBracket();
		}

		await expect(brackets.locators.startRoundButton).toBeVisible();
		await brackets.openGroup("B");
		await isNotVisible(brackets.locators.startRoundButton);
		await brackets.openGroup("A");

		await brackets.startRound();
		await expect(brackets.match(9)).toBeVisible();

		const admin = await brackets.nav.openAdmin();
		// drop out the top seed, playing in group A
		await admin.dropOutTeam(0);

		await brackets.goto(tournament.id);

		await brackets.resetRound();
		await brackets.startRound();
		await expect(brackets.locators.byeTeam).toBeVisible();
	});

	test("swiss tournament with early advance replaying & giving a bye to a lone team", async ({
		page,
		factories,
	}) => {
		test.slow();

		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SWISS_EARLY_ADVANCE_TO_TOP_CUT,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(3));

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await brackets.finalize();

		// round 1: Team 1 vs. Team 2, Team 3 gets a bye
		const roundOneMatch = await brackets.openMatch(1);
		await roundOneMatch.openTab("action");
		await roundOneMatch.reportResultForTeam({
			teamName: "Team 1",
			mapsToReport: 2,
		});
		await roundOneMatch.backToBracket();

		// round 2: Team 1 vs. Team 3, Team 2 gets a bye
		await brackets.startRound();
		const roundTwoMatch = await brackets.openMatch(3);
		await roundTwoMatch.openTab("action");
		// Team 3 reaches the advance threshold and is done with the bracket
		await roundTwoMatch.reportResultForTeam({
			teamName: "Team 3",
			mapsToReport: 2,
		});
		await roundTwoMatch.backToBracket();

		// round 3: Team 1 & Team 2 are the only ones left so they replay their round 1 match
		await brackets.startRound();
		await expect(brackets.match(5)).toContainText("Team 1");
		await expect(brackets.match(5)).toContainText("Team 2");
		const roundThreeMatch = await brackets.openMatch(5);
		await roundThreeMatch.openTab("action");
		await roundThreeMatch.reportResultForTeam({
			teamName: "Team 1",
			mapsToReport: 2,
		});
		await roundThreeMatch.backToBracket();

		// round 4: Team 2 is alone in the round so they get a bye
		await brackets.startRound();
		await expect(brackets.locators.byeTeam).toHaveText([
			"BYE: Team 3",
			"BYE: Team 2",
			"BYE: Team 2",
		]);

		// every team has advanced so the last round is never played
		await isNotVisible(brackets.roundLabel(5));
		await isNotVisible(brackets.locators.startRoundButton);

		await brackets.selectBracket("Top Cut");
		await brackets.finalize();
		await expect(brackets.match(8)).toBeVisible();
	});

	test("swiss rounds set individually keep their own best of", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SWISS_ONLY,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		const mapListDialog = await brackets.openFinalizeDialog();
		await mapListDialog.toggleRoundsIndividually();
		await mapListDialog.increaseMapCount("first");
		await mapListDialog.confirm();

		await expect(page.getByText("Bo5", { exact: true })).toBeVisible();

		for (const matchId of [1, 2]) {
			const match = await brackets.openMatch(matchId);
			await match.openTab("action");
			await match.reportResult({ mapsToReport: 3 });
			await match.backToBracket();
		}

		await brackets.startRound();
		await expect(brackets.match(3)).toBeVisible();
		await expect(page.getByText("Bo3", { exact: true })).toBeVisible();
	});

	test("prepared swiss rounds set individually reopen as such and reset when the switch is turned off", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: upcomingTournamentTimes(),
			bracketProgression: SWISS_ONLY,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		const prepareDialog = await brackets.openPrepareMapsDialog();
		await prepareDialog.toggleRoundsIndividually();
		await prepareDialog.increaseMapCount("last");
		await prepareDialog.confirm();

		await brackets.goto(tournament.id);
		const reopenedDialog = await brackets.openPrepareMapsDialog();
		await expect(
			reopenedDialog.locators.setRoundsIndividuallyInput,
		).toBeChecked();
		await expect(reopenedDialog.locators.roundMapCounts).toHaveText([
			"3",
			"3",
			"5",
		]);

		await reopenedDialog.toggleRoundsIndividually();
		await expect(
			reopenedDialog.locators.setRoundsIndividuallyInput,
		).not.toBeChecked();
		await expect(reopenedDialog.locators.roundMapCounts).toHaveText([
			"3",
			"3",
			"3",
		]);
	});
});
