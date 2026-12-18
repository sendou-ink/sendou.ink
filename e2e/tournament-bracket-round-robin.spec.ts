import type { TournamentTiebreaker } from "~/db/tables-json";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createTeams,
	ROUND_ROBIN,
	RR_TO_SE_WITH_UNDERGROUND,
	startedTournamentTimes,
	TO_MAP_POOL,
	teamSeeds,
} from "./helpers/tournament";
import { MatchProfilePage } from "./pages/settings/match-profile-page";
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentMatchPage } from "./pages/tournament/tournament-match-page";

test.describe("Tournament bracket round robin", () => {
	test("starts a round robin bracket with unevenly sized groups (5 teams)", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: RR_TO_SE_WITH_UNDERGROUND,
			mapPoolMaps: TO_MAP_POOL,
		});
		// 5 checked in teams -> groups of 3 and 2 with different round counts
		await createTeams(factories, tournament.id, teamSeeds(5));

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await brackets.finalize();

		// bracket starts without an "Invalid map count" error -> matches are rendered
		await expect(brackets.locators.matches.first()).toBeVisible();
	});

	test("applies a custom tiebreaker order to standings", async ({
		page,
		factories,
	}) => {
		const tiebreakers: TournamentTiebreaker[] = [
			"MAP_RECORD",
			"SET_RECORD",
			"WINS_AGAINST_TIED",
			"KNOCKOUTS",
		];
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: ROUND_ROBIN.map((stage) => ({
				...stage,
				settings: { ...stage.settings, tiebreakers },
			})),
			mapPoolMaps: TO_MAP_POOL,
		});
		const teams = await createTeams(factories, tournament.id, teamSeeds(4));
		await factories.TournamentFactory.startBracket(tournament.id, {
			maps: ({ number }) => {
				const count = number === 2 ? 5 : 3;
				return {
					count,
					type: "BEST_OF",
					list: TO_MAP_POOL.slice(0, count),
				};
			},
		});
		await factories.TournamentFactory.playMatches(tournament.id, {
			roundNumbers: [1],
			winnerTeamIds: [teams[0].id, teams[1].id],
		});
		await factories.TournamentFactory.playMatches(tournament.id, {
			roundNumbers: [2],
			winnerTeamIds: [teams[1].id, teams[2].id],
		});
		await factories.TournamentFactory.playMatches(tournament.id, {
			roundNumbers: [3],
			winnerTeamIds: [teams[0].id, teams[3].id],
		});

		await impersonate(page);
		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		await expect
			.poll(() => brackets.groupStandingsTeamNames())
			.toEqual([["Team 2", "Team 1", "Team 3", "Team 4"]]);
		await expect
			.poll(() => brackets.groupStandingsTiebreakerLabels())
			.toEqual([["W/L (M)", "W/L", "TB", "KOs"]]);
	});

	test("organizer edits a match after it is done", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: ROUND_ROBIN,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, [
			{ rosterSize: 5 },
			{ rosterSize: 5 },
		]);
		// played with the first four members of each team
		const [{ id: matchId }] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		await factories.TournamentFactory.playMatches(tournament.id);

		await impersonate(page);

		const match = new TournamentMatchPage(page);
		await match.goto({ tournamentId: tournament.id, matchId });

		await match.openTab("admin");
		await expect(match.editResultButton(0)).toBeVisible();
		await isNotVisible(match.locators.koResultText);
		await match.editResultButton(0).click();
		await match.editResultPlayerCheckbox("alpha", 3).click();
		await match.editResultPlayerCheckbox("alpha", 4).click();
		// RR collects KO, which shows the edit went through
		await match.locators.koCheckbox.check();
		await match.saveResult(0);

		await expect(match.editResultButton(0)).toBeVisible();
		await expect(match.locators.koResultText).toBeVisible();
	});

	test("changes to picked map pool & best of", async ({ page, factories }) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: ROUND_ROBIN,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(2));

		await impersonate(page);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);

		const eventEdit = await admin.editEventInfo();
		await eventEdit.goToStep("maps");
		await eventEdit.clearMapPool();
		await eventEdit.pasteMapPool(MapPool.CB);
		await eventEdit.save();

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		const mapListDialog = await brackets.openFinalizeDialog();
		await mapListDialog.increaseMapCount("first");
		await mapListDialog.confirm();

		const match = await brackets.openMatch(await brackets.firstMatchId());
		// Bo5 of clam blitz: one mode icon + ×5 count text
		await expect(match.modeProgress("CB")).toBeVisible();
		await expect(match.mapCountText(5)).toBeVisible();
	});

	test("reopens round robin match and changes score", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: ROUND_ROBIN,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));

		// the two passes play rounds 1 and 2, so the winner of a match whose participants already played on gets changed
		const [, { id: matchId }] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		await factories.TournamentFactory.playMatches(tournament.id);
		await factories.TournamentFactory.playMatches(tournament.id);

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await expect(brackets.matchScores(matchId)).toHaveText(["2", "0"]);

		const match = await brackets.openMatch(matchId);
		await match.openTab("admin");
		await match.reopen();
		// switching tabs is a `defaultShouldRevalidate: false` navigation that would
		// abort the in-flight post-reopen revalidation, leaving the match "over"
		await expect(match.tab("action")).toBeVisible();
		await isNotVisible(match.locators.reopenMatchButton);
		await match.openTab("action");
		await match.undoLastReport();
		await match.reportResult({
			mapsToReport: 2,
			winner: 2,
			setEnds: true,
		});

		await match.backToBracket();
		await expect(brackets.matchScores(matchId)).toHaveText(["0", "2"]);
	});

	test("user no screen setting affects tournament match", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: ROUND_ROBIN,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, [
			{ members: [ADMIN_ID] },
			...teamSeeds(3),
		]);

		await impersonate(page);

		const matchProfile = new MatchProfilePage(page);
		await matchProfile.goto();
		await matchProfile.enableNoScreen();

		// the first match has Sendou's team in it, the second does not
		const [ownMatch, otherMatch] =
			await factories.TournamentFactory.startBracket(tournament.id);

		const match = new TournamentMatchPage(page);
		await match.goto({ tournamentId: tournament.id, matchId: ownMatch.id });
		await expect(match.locators.screenBanned).toBeVisible();

		await match.goto({ tournamentId: tournament.id, matchId: otherMatch.id });
		await expect(match.locators.screenAllowed).toBeVisible();
	});

	test("hosts a 'play all' round robin stage", async ({ page, factories }) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: ROUND_ROBIN,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(2));

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		const mapListDialog = await brackets.openFinalizeDialog();
		await mapListDialog.setCountType("PLAY_ALL");
		await mapListDialog.confirm();

		const match = await brackets.openMatch(await brackets.firstMatchId());
		await expect(match.playAllText(3)).toBeVisible();
		await match.openTab("action");
		// the set goes on to its third map although the first two decided the winner
		await match.reportResult({ mapsToReport: 3 });
		await expect(match.locators.finalBanner).toBeVisible();
		await expect(match.score([3, 0])).toBeVisible();
	});
});
