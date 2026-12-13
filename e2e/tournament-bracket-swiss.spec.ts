import type { TournamentTiebreaker } from "~/db/tables-json";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createTeams,
	playMatchesById,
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
	test("uses a custom tiebreaker order for Swiss standings", async ({
		page,
		factories,
	}) => {
		const tiebreakers: TournamentTiebreaker[] = [
			"OPPONENT_SET_WIN_PERCENTAGE",
			"SET_RECORD",
			"LOSSES_AGAINST_TIED",
			"MAP_RECORD",
			"OPPONENT_MAP_WIN_PERCENTAGE",
		];
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SWISS_ONLY.map((stage) => ({
				...stage,
				settings: { ...stage.settings, tiebreakers },
			})),
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		await factories.TournamentFactory.playOut(tournament.id);

		await impersonate(page);
		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		await expect
			.poll(() => brackets.groupStandingsTiebreakerLabels())
			.toEqual([["OW%", "W/L", "TB", "W/L (M)", "OW% (M)"]]);
	});

	test("swiss tournament with bracket advancing/unadvancing & dropping out a team", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SWISS_TO_TOP_CUT,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(16));
		await factories.TournamentFactory.startBracket(tournament.id);

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		// group A's first round, the other group of 8 teams is on its own page
		await expect(brackets.locators.matches).toHaveCount(4);
		await isNotVisible(brackets.locators.startRoundButton);
		await playMatchesById(factories, tournament.id, await brackets.matchIds());

		await brackets.goto(tournament.id);
		await expect(brackets.locators.startRoundButton).toBeVisible();
		await brackets.openGroup("B");
		await expect(brackets.locators.matches).toHaveCount(4);
		await isNotVisible(brackets.locators.startRoundButton);
		await brackets.openGroup("A");

		await brackets.startRound();
		await expect(brackets.locators.matches).toHaveCount(8);

		const admin = await brackets.nav.openAdmin();
		// drop out the top seed, playing in group A
		await admin.dropOutTeam(0);

		await brackets.goto(tournament.id);

		await brackets.resetRound();
		await expect(brackets.locators.matches).toHaveCount(4);
		await brackets.startRound();
		// seven teams left in the group
		await expect(brackets.locators.byeTeam).toBeVisible();
	});

	test("swiss tournament with early advance replaying & giving a bye to a lone team", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SWISS_EARLY_ADVANCE_TO_TOP_CUT,
			mapPoolMaps: TO_MAP_POOL,
		});
		const [teamOne, , teamThree] = await createTeams(
			factories,
			tournament.id,
			teamSeeds(3),
		);
		const play = (winnerTeamId: number) =>
			factories.TournamentFactory.playMatches(tournament.id, {
				winnerTeamIds: [winnerTeamId],
			});

		// round 1: Team 1 vs. Team 2, Team 3 gets a bye
		await factories.TournamentFactory.startBracket(tournament.id);
		await play(teamOne.id);

		await impersonate(page);

		// the swiss bracket by its index: without one the page opens the top cut once swiss has no round to play
		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id, 0);
		await expect(brackets.matchesBetween("Team 1", "Team 2")).toHaveCount(1);
		await expect(brackets.locators.byeTeam).toHaveText(["BYE: Team 3"]);

		// round 2: Team 1 vs. Team 3, Team 2 gets a bye
		await brackets.startRound();
		await expect(brackets.matchesBetween("Team 1", "Team 3")).toHaveCount(1);
		// Team 3 reaches the advance threshold and is done with the bracket
		await play(teamThree.id);

		// round 3: Team 1 & Team 2 are the only ones left so they replay their round 1 match
		await brackets.goto(tournament.id, 0);
		await brackets.startRound();
		await expect(brackets.matchesBetween("Team 1", "Team 2")).toHaveCount(2);
		await play(teamOne.id);

		// round 4: Team 2 is alone in the round so they get a bye
		await brackets.goto(tournament.id, 0);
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
		await isNotVisible(brackets.locators.matches);
		await brackets.finalize();
		await expect(brackets.locators.matches.first()).toBeVisible();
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
		await mapListDialog.setRoundsIndividually(true);
		await mapListDialog.increaseMapCount("first");
		await mapListDialog.confirm();

		await expect(brackets.locators.matches).toHaveCount(2);
		await expect(brackets.bestOfText(5)).toBeVisible();
		await isNotVisible(brackets.bestOfText(3));

		await playMatchesById(factories, tournament.id, await brackets.matchIds());

		await brackets.goto(tournament.id);
		await brackets.startRound();
		await expect(brackets.locators.matches).toHaveCount(4);
		await expect(brackets.bestOfText(3)).toBeVisible();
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
		await prepareDialog.setRoundsIndividually(true);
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

		await reopenedDialog.setRoundsIndividually(false);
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
