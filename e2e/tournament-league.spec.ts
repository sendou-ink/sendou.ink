import { addDays, addHours, subDays } from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import type { Factories } from "./helpers/factories";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createTeams,
	ROUND_ROBIN,
	startedTournamentTimes,
	TO_MAP_POOL,
} from "./helpers/tournament";
import { TournamentDivisionsPage } from "./pages/tournament/tournament-divisions-page";
import { TournamentMatchPage } from "./pages/tournament/tournament-match-page";
import { TournamentMatchesPage } from "./pages/tournament/tournament-matches-page";

test.describe("Tournament league", () => {
	test("teams agree on a time, decline a reschedule, the organizer overrides it and the set gets played", async ({
		page,
		factories,
	}) => {
		const { tournament, opponentTeam, matchId } = await createLeagueSet(
			factories,
			// playable since yesterday, so the set can be scheduled and played
			{ playableAt: subDays(new Date(), 1) },
		);
		const matchPage = new TournamentMatchPage(page);
		const nzapTime = addHours(addDays(new Date(), 2), 1);
		const opponentTime = addHours(addDays(new Date(), 3), 1);

		// N-ZAP proposes a time; the set has no time yet so the schedule tab opens by itself
		await impersonate(page, NZAP_TEST_ID);
		await matchPage.goto({ tournamentId: tournament.id, matchId });
		await expect(matchPage.locators.unscheduledBanner).toBeVisible();
		await isNotVisible(matchPage.locators.stageBanner);
		await matchPage.proposeTime(nzapTime);
		await expect(matchPage.locators.ownCandidateTimes).toHaveCount(1);
		// only the other team can pick a candidate
		await isNotVisible(matchPage.locators.pickCandidateButtons);

		// the opponent answers with a time of their own, then picks N-ZAP's after all
		await impersonate(page, opponentTeam.ownerUserId);
		await matchPage.goto({ tournamentId: tournament.id, matchId });
		await expect(matchPage.locators.opponentCandidateTimes).toHaveCount(1);
		await matchPage.proposeTime(opponentTime);
		await expect(matchPage.locators.candidateTimes).toHaveCount(2);
		await matchPage.pickCandidate();
		await expect(matchPage.locators.agreedTime).toBeVisible();
		await expect(matchPage.locators.candidateTimes).toHaveCount(0);
		// agreed and playable: the stage banner is back and the set can be reported
		await expect(matchPage.locators.stageBanner).toBeVisible();

		// N-ZAP asks for another time as a favor, the opponent keeps the agreed one
		await impersonate(page, NZAP_TEST_ID);
		await matchPage.goto({ tournamentId: tournament.id, matchId });
		await matchPage.openTab("schedule");
		await matchPage.proposeTime(addHours(nzapTime, 2));
		await expect(matchPage.locators.candidateTimes).toHaveCount(1);

		await impersonate(page, opponentTeam.ownerUserId);
		await matchPage.goto({ tournamentId: tournament.id, matchId });
		await matchPage.openTab("schedule");
		await matchPage.rejectReschedule();
		await expect(matchPage.locators.candidateTimes).toHaveCount(0);
		await expect(matchPage.locators.agreedTime).toBeVisible();

		// the organizer's time is final and closes the board
		await impersonate(page, ADMIN_ID);
		await matchPage.goto({ tournamentId: tournament.id, matchId });
		await matchPage.openTab("admin");
		await matchPage.organizerSetTime(addHours(opponentTime, 3));
		await matchPage.openTab("schedule");
		await expect(matchPage.locators.setByOrganizerText).toBeVisible();
		await isNotVisible(matchPage.locators.proposeTimesButton);

		// the scheduled set shows up on the matches page, and gets played like any other
		const matchesPage = new TournamentMatchesPage(page);
		await matchesPage.goto(tournament.id);
		await expect(matchesPage.scheduledSet(matchId)).toBeVisible();

		await impersonate(page, NZAP_TEST_ID);
		await matchPage.goto({ tournamentId: tournament.id, matchId });
		await matchPage.openTab("action");
		await matchPage.reportResult({ mapsToReport: 2 });
		await expect(matchPage.locators.finalBanner).toBeVisible();

		await matchesPage.goto(tournament.id);
		await matchesPage.openPastTab();
		await expect(matchesPage.pastSet(matchId)).toBeVisible();
	});

	test("a set can't be played before the teams agree on a time or the round is playable", async ({
		page,
		factories,
	}) => {
		const { tournament, matchId } = await createLeagueSet(
			factories,
			// the board opens a day before the round is playable
			{ playableAt: addDays(new Date(), 7) },
		);

		await impersonate(page, NZAP_TEST_ID);
		const matchPage = new TournamentMatchPage(page);
		await matchPage.goto({ tournamentId: tournament.id, matchId });

		await expect(matchPage.locators.leagueNotOpenBanner).toBeVisible();
		await isNotVisible(matchPage.locators.scheduleTab);
		await isNotVisible(matchPage.locators.stageBanner);
	});

	test("a league of several divisions lists them on the divisions page, each leading to its bracket", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create(
			{
				authorId: ADMIN_ID,
				startTimes: startedTournamentTimes(),
				bracketProgression: [
					{ ...ROUND_ROBIN[0], name: "Division 1" },
					{ ...ROUND_ROBIN[0], name: "Division 2" },
				],
				mapPoolMaps: TO_MAP_POOL,
			},
			{ isLeague: true },
		);
		// Team 1 & Team 2 play in Division 1, Team 3 & Team 4 in Division 2
		await createTeams(factories, tournament.id, [
			{},
			{},
			{ startingBracketIdx: 1 },
			{ startingBracketIdx: 1 },
		]);

		await impersonate(page, ADMIN_ID);
		const divisions = new TournamentDivisionsPage(page);
		await divisions.goto(tournament.id);

		await expect(divisions.locators.divisionLinks).toHaveCount(2);

		const brackets = await divisions.openDivision("Division 2");

		await expect(brackets.bracketTeamName("Team 3").first()).toBeVisible();
		await isNotVisible(brackets.bracketTeamName("Team 1"));
	});
});

/** A two team league of N-ZAP's team and an opponent with its only round started, playable at the given time. */
async function createLeagueSet(
	factories: Factories,
	{ playableAt }: { playableAt: Date },
) {
	const tournament = await factories.TournamentFactory.create(
		{
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: ROUND_ROBIN,
			mapPoolMaps: TO_MAP_POOL,
		},
		{ isLeague: true },
	);
	const [nzapTeam, opponentTeam] = await createTeams(factories, tournament.id, [
		{ members: [NZAP_TEST_ID] },
		{},
	]);
	const [match] = await factories.TournamentFactory.startBracket(
		tournament.id,
		{ isPlayableAt: () => dateToDatabaseTimestamp(playableAt) },
	);

	return { tournament, nzapTeam, opponentTeam, matchId: match.id };
}
