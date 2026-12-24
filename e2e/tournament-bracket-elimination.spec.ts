import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createTeams,
	DOUBLE_ELIMINATION,
	startedTournamentTimes,
	TO_MAP_POOL,
	teamSeeds,
} from "./helpers/tournament";
import { NotificationsPage } from "./pages/notifications/notifications-page";
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentAdminStreamPage } from "./pages/tournament/tournament-admin-stream-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentMatchPage } from "./pages/tournament/tournament-match-page";
import { UserResultsPage } from "./pages/user/user-results-page";

/** The losers bracket final of a 4 team double elimination, the first losers round with a match played in it. */
const DE_LOSERS_ROUND_ID = 3;
const CAST_ACCOUNT = "test";

test.describe("Tournament bracket elimination", () => {
	test("reopens a match only while no later match depends on it and lets the captain report it again", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: DOUBLE_ELIMINATION,
		});
		const teams = await createTeams(factories, tournament.id, [
			{ members: [NZAP_TEST_ID] },
			...teamSeeds(3),
		]);
		const matches = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		const nzapsMatchId = matches[0].id;
		const adjacentMatchId = matches[1].id;
		const losersMatchId = matches[3].id;
		// both winners semifinals are played and one map of the losers match their losers meet in
		await factories.TournamentFactory.playMatches(tournament.id, {
			matchIds: [nzapsMatchId, adjacentMatchId],
		});
		await factories.TournamentFactory.playMatches(tournament.id, {
			matchIds: [losersMatchId],
			mapCount: 1,
		});

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		await test.step("N-ZAP's match can't be reopened while the losers match depends on it", async () => {
			const match = await brackets.openMatch(nzapsMatchId);
			await match.openTab("admin");
			await expect(match.editResultButton(0)).toBeVisible();
			await isNotVisible(match.locators.reopenMatchButton);
			await match.backToBracket();
		});

		await test.step("undoing the losers match's score makes it reopenable", async () => {
			let match = await brackets.openMatch(losersMatchId);
			await match.openTab("action");
			await match.undoLastReport();
			await expect(match.score([0, 0])).toBeVisible();
			await match.backToBracket();

			match = await brackets.openMatch(nzapsMatchId);
			await match.openTab("admin");
			await match.reopen();
			await expect(match.score([1, 0])).toBeVisible();
		});

		await test.step("N-ZAP undoes the last map and the other team takes the set instead", async () => {
			await impersonate(page, NZAP_TEST_ID);
			await brackets.goto(tournament.id);
			const match = await brackets.openMatch(nzapsMatchId);
			await match.openTab("action");
			await match.undoLastReport();
			await expect(match.score([0, 0])).toBeVisible();
			await match.reportResult({ mapsToReport: 2, winner: 2 });
			await match.backToBracket();
			await expect(
				brackets.participantInRound(DE_LOSERS_ROUND_ID, teams[0].id),
			).toBeVisible();
		});
	});

	test("losers bracket team winning grand finals forces a bracket reset", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: DOUBLE_ELIMINATION,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		const matches = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		const [grandFinals, reset] = matches.slice(-2);
		// winners semifinals, then the winners final and losers semifinal, then the losers final: the
		// winners bracket team faces the team it beat in the winners final
		for (let pass = 0; pass < 3; pass++) {
			await factories.TournamentFactory.playMatches(tournament.id);
		}

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		// the losers bracket team (bravo side of grand finals) takes the first set,
		// which is only enough to even out the sets lost
		await brackets.reportMatch(grandFinals.id, { mapsToReport: 2, winner: 2 });

		await expect(
			brackets.roundHeader(TOURNAMENT.ROUND_NAMES.BRACKET_RESET),
		).toBeVisible();
		await isNotVisible(brackets.locators.finalizeTournamentButton);

		await brackets.reportMatch(reset.id, { mapsToReport: 2 });

		await expect(brackets.locators.finalizeTournamentButton).toBeVisible();
	});

	test("completes and finalizes a small tournament with badge assigning", async ({
		page,
		factories,
	}) => {
		const badges = await factories.BadgeFactory.createMany(2);
		const tournament = await factories.TournamentFactory.create({
			name: "In The Zone 22",
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: DOUBLE_ELIMINATION,
			mapPoolMaps: TO_MAP_POOL,
			badges: badges.map((badge) => badge.id),
		});
		const teams = await createTeams(factories, tournament.id, [
			{ members: [ADMIN_ID] },
			{},
		]);
		await factories.TournamentFactory.playOut(tournament.id);

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		const finalizeDialog = await brackets.openFinalizeTournamentDialog();
		await finalizeDialog.selectBadgeReceiver(0, teams[0].id);
		await finalizeDialog.selectBadgeReceiver(1, teams[1].id);
		await finalizeDialog.confirm();
		// toasts render hidden in e2e runs
		await expect(brackets.locators.tournamentFinalizedToast).toBeAttached();

		const results = await brackets.nav.openResults();
		// seed performance rating shows up after tournament is finalized
		await expect(results.locators.sprHeader).toBeVisible();

		const userResults = new UserResultsPage(page);
		await userResults.goto(ADMIN_ID);

		await expect(userResults.tournamentName("In The Zone 22")).toBeVisible();

		const notifications = new NotificationsPage(page);
		await notifications.goto();

		await expect(
			notifications.locators.items.filter({ hasText: "New badge" }),
		).toBeVisible();
	});

	test("holds a match queued for the stream until it goes on stream", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: DOUBLE_ELIMINATION,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		await factories.TournamentFactory.addCastAccount({
			tournamentId: tournament.id,
			twitchAccount: CAST_ACCOUNT,
		});
		const [wbSemiOne, wbSemiTwo, wbFinal] =
			await factories.TournamentFactory.startBracket(tournament.id);
		await factories.TournamentFactory.playMatches(tournament.id, {
			matchIds: [wbSemiOne.id],
		});

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		// the winners final, one of its teams still playing: queued before it is playable, so held
		let match = await brackets.openMatch(wbFinal.id);
		await match.openTab("admin");
		await match.addToStreamQueue(CAST_ACCOUNT);

		await factories.TournamentFactory.playMatches(tournament.id, {
			matchIds: [wbSemiTwo.id],
		});

		await brackets.goto(tournament.id);
		await expect(brackets.locators.castBadges).toHaveCount(1);
		await isNotVisible(brackets.locators.liveBadges);
		match = await brackets.openMatch(wbFinal.id);
		await match.openTab("admin");
		await expect(match.locators.releaseMatchButton).toBeVisible();
		// a held match still shows the pool & room pass so players can join
		await expect(match.locators.poolLabel).toBeVisible();
		await expect(match.locators.roomPass).toBeVisible();

		// going on stream releases it; the bracket badge flips from CAST to LIVE
		const stream = new TournamentAdminStreamPage(page);
		await stream.goto(tournament.id);
		await stream.nextMatch(CAST_ACCOUNT);
		await expect(stream.onStreamEntry(CAST_ACCOUNT)).toBeVisible();

		await brackets.goto(tournament.id);
		await expect(brackets.locators.liveBadges).toHaveCount(1);
		await isNotVisible(brackets.locators.castBadges);
		match = await brackets.openMatch(wbFinal.id);
		await expect(match.locators.stageBanner).toBeVisible();
	});

	test("resets bracket", async ({ page, factories }) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: DOUBLE_ELIMINATION,
			mapPoolMaps: TO_MAP_POOL,
		});
		// the top seed has not checked in, leaving 15 teams and a first round bye
		await createTeams(factories, tournament.id, [
			{ isCheckedIn: false },
			...teamSeeds(15),
		]);
		await factories.TournamentFactory.startBracket(tournament.id);
		const { matchId } = await factories.TournamentFactory.firstPlayableMatch(
			tournament.id,
		);
		await factories.TournamentFactory.playMatches(tournament.id, {
			matchIds: [matchId],
		});

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await expect
			.poll(() => firstRoundSlots(brackets))
			.toEqual({
				slots: 16,
				byes: 1,
			});
		await expect(brackets.matchScores(matchId)).toHaveText(["2", "0"]);

		const admin = await brackets.nav.openAdmin();
		await admin.resetBracket("Main bracket");

		await admin.adminTab("Teams").click();
		await admin.checkTeamIn(0);

		const bracketsAfterReset = await admin.nav.openBrackets();
		await bracketsAfterReset.finalize();
		// the bye and the result reported are gone
		await expect
			.poll(() => firstRoundSlots(bracketsAfterReset))
			.toEqual({
				slots: 16,
				byes: 0,
			});
		await expect(
			bracketsAfterReset.matchScores(await bracketsAfterReset.firstMatchId()),
		).toHaveText(["0", "0"]);
	});

	test("dropping team out ends ongoing match early and auto-forfeits losers bracket match", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: DOUBLE_ELIMINATION,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		const matches = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		const ongoingMatchId = matches[0].id;
		const adjacentMatchId = matches[1].id;
		const losersMatchId = matches[3].id;
		await factories.TournamentFactory.playMatches(tournament.id, {
			matchIds: [ongoingMatchId],
			mapCount: 1,
		});

		await impersonate(page);

		// the fourth team is the bravo side of the ongoing match
		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		await admin.dropOutTeam(3);

		// dropping out ended the ongoing match early
		const match = new TournamentMatchPage(page);
		await match.goto({ tournamentId: tournament.id, matchId: ongoingMatchId });
		await expect(match.locators.finalBanner).toBeVisible();

		// completing the adjacent match sends its loser to the losers bracket
		await factories.TournamentFactory.playMatches(tournament.id, {
			matchIds: [adjacentMatchId],
		});

		// the losers match, now holding the dropped team, ended early as well
		await match.goto({ tournamentId: tournament.id, matchId: losersMatchId });
		await expect(match.locators.finalBanner).toBeVisible();
	});
});

/** How many team slots the first round has and how many of its matches are byes. */
async function firstRoundSlots(brackets: TournamentBracketsPage) {
	const names = await brackets.firstRoundTeamNames();

	return {
		slots: names.length,
		byes: names.filter((name) => name === "").length / 2,
	};
}
