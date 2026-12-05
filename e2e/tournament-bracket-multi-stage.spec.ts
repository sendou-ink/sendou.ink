import { addHours, subMinutes } from "date-fns";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createTeams,
	playMatchesById,
	ROSTER_SIZE,
	RR_TO_SE,
	RR_TO_SE_WITH_UNDERGROUND,
	RR_TOP_4_TO_SE,
	SOS_BRACKETS,
	startedTournamentTimes,
	TO_MAP_POOL,
	TWO_STARTING_BRACKETS,
	teamSeeds,
} from "./helpers/tournament";
import { CalendarNewEventPage } from "./pages/calendar/calendar-new-event-page";
import { TopRightButtons } from "./pages/layout/top-right-buttons";
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentAdminRegistrationPage } from "./pages/tournament/tournament-admin-registration-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentPage } from "./pages/tournament/tournament-page";
import { TournamentSeedsPage } from "./pages/tournament/tournament-seeds-page";
import { TournamentTeamsPage } from "./pages/tournament/tournament-teams-page";

test.describe("Tournament bracket multi stage", () => {
	test("completes and finalizes a small tournament (RR->SE w/ underground bracket)", async ({
		page,
		factories,
	}) => {
		const badges = await factories.BadgeFactory.createMany(2);
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: RR_TO_SE_WITH_UNDERGROUND,
			badges: badges.map((badge) => badge.id),
		});
		// groups of 3 and 4; the factory plays every match with the higher seed
		// winning, dropping teams 5, 6 and 7 into the underground bracket's placements
		const teams = await createTeams(factories, tournament.id, teamSeeds(7));
		await factories.TournamentFactory.playOut(tournament.id);

		// captain of one of the underground bracket teams
		await impersonate(page, teams[4].ownerUserId);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		await brackets.selectBracket("Underground");
		await brackets.checkInBracket();

		await impersonate(page);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		await admin.checkTeamInToBracket(teams[6].id, "Underground bracket");

		// the checked in teams meet in the underground bracket; score reporting and
		// starting brackets from the UI are covered by other tests
		const laterMatches = await factories.TournamentFactory.playOut(
			tournament.id,
			[2, 1],
		);
		const finalStageMatch = laterMatches.find(
			(played) => played.bracketIdx === 1,
		);
		invariant(finalStageMatch, "No match of the final stage was played");

		await brackets.goto(tournament.id, 1);
		const finalizeDialog = await brackets.openFinalizeTournamentDialog();
		await finalizeDialog.setAssignBadgesLater(true);
		await finalizeDialog.confirm();

		// after finalizing the tournament, the admin tab disappears so the
		// reopen action is no longer reachable
		const match = await brackets.openMatch(finalStageMatch.id);
		await expect(match.tab("result")).toBeVisible();
		await isNotVisible(match.tab("admin"));
		await isNotVisible(match.locators.reopenMatchButton);
	});

	// https://github.com/sendou-ink/sendou.ink/issues/2607
	test("seeds the follow-up single elimination so group rivals rematch as late as possible", async ({
		page,
		factories,
	}) => {
		// 4 groups of 4, every team advancing -> 16 team single elimination. The seeding rules themselves
		// are unit tested (Seeding.forFollowUpBracket), this is that the bracket shown is seeded by them
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: RR_TOP_4_TO_SE,
		});
		await createTeams(factories, tournament.id, teamSeeds(16));
		await factories.TournamentFactory.playOut(tournament.id);

		await impersonate(page);
		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await brackets.selectBracket("Groups stage");
		let groups: string[][] = [];
		await expect
			.poll(async () => {
				groups = await brackets.groupStandingsTeamNames();
				return groups.map((group) => group.length);
			})
			.toEqual([4, 4, 4, 4]);

		await brackets.selectBracket("Final stage");
		await expect
			.poll(async () =>
				seedingFlaws(await brackets.firstRoundTeamNames(), groups),
			)
			.toEqual([]);
	});

	test("shows tournament results on user profile after finalized tournament", async ({
		page,
		factories,
	}) => {
		// progression editing, score reporting and the finalize dialog are covered
		// by other tests; only the result pages themselves are under test here
		const players = await factories.UserFactory.createMany(ROSTER_SIZE * 2);
		const teamRosters = [
			players.slice(0, ROSTER_SIZE),
			players.slice(ROSTER_SIZE),
		].map((roster) => roster.map((player) => player.id));

		const tournament = await factories.TournamentFactory.createPlayed(
			{
				name: "Swim or Sink 101",
				authorId: ADMIN_ID,
				startTimes: startedTournamentTimes(),
				bracketProgression: RR_TO_SE,
			},
			{ teamRosters, playedOut: "all" },
		);

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		const results = await brackets.nav.openResults();
		await results.expandTeam(0);
		const userPage = await results.openMember(0);

		await userPage.openSeasons();
		await expect(userPage.locators.seasonsTournamentResult).toBeVisible();

		await userPage.backToProfile();

		const userResults = await userPage.openResults();
		await expect(
			userResults.locators.tournamentNameCells.first(),
		).toContainText("Swim or Sink 101");

		await userResults.openMates(0);
		await expect(userResults.matesListItems(0)).toHaveCount(3);
	});

	test("changes SOS format and progresses with it", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SOS_BRACKETS,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, [
			{ members: [ADMIN_ID] },
			...teamSeeds(3),
		]);

		await impersonate(page);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);

		const eventEdit = await admin.editEventInfo();
		await eventEdit.deleteLastBracket();
		await eventEdit.pickLastPlacements([3, 4]);
		await eventEdit.save();

		// the group's matches in round order, the last round's first being the one Sendou's team (Team 1) is not in
		const groupMatches = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		const lastGroupMatch = groupMatches[4];
		await playMatchesById(
			factories,
			tournament.id,
			groupMatches
				.filter((match) => match.id !== lastGroupMatch.id)
				.map((match) => match.id),
		);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		// Sendou's team has finished its group's matches, the header says so while the last one plays out
		await expect(
			new TopRightButtons(page).globalStatus("Waiting for match"),
		).toBeVisible();

		await playMatchesById(factories, tournament.id, [lastGroupMatch.id]);
		await brackets.goto(tournament.id);

		// too few teams placed into the Hammerhead bracket for it to be played, the group's bottom two play the Mako bracket
		await brackets.selectBracket("Hammerhead");
		await isNotVisible(brackets.locators.bracketsViewer);

		await brackets.selectBracket("Mako");
		await expect(brackets.locators.bracketsViewer).toBeVisible();

		await brackets.finalize();
		await expect(brackets.locators.matches.first()).toBeVisible();
	});

	test("adds a player of one team to another team's roster as the organizer", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
		});
		const doubleRegistrant = await factories.UserFactory.create({
			defaultName: "Duplicate Dave",
		});
		const teams = await createTeams(factories, tournament.id, [
			{ members: [doubleRegistrant.id] },
			...teamSeeds(3),
		]);
		await factories.TournamentFactory.startBracket(tournament.id);

		await impersonate(page);

		const teamsPage = new TournamentTeamsPage(page);
		await teamsPage.goto(tournament.id);
		await expect(teamsPage.memberNamed("Duplicate Dave")).toHaveCount(1);

		const registration = new TournamentAdminRegistrationPage(page);
		await registration.gotoEdit(tournament.id, teams[2].id);
		await registration.addMember("Duplicate Dave");
		await registration.save();

		await teamsPage.goto(tournament.id);
		await expect(teamsPage.memberNamed("Duplicate Dave")).toHaveCount(2);
	});

	test("conducts a tournament with many starting brackets", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SOS_BRACKETS,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(16));

		await impersonate(page);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);

		const eventEdit = await admin.editEventInfo();
		await eventEdit.deleteLastBracket();
		await eventEdit.makeAllBracketsStartingBrackets();

		await eventEdit.setBracketFormat(0, "Single elimination");
		await eventEdit.setBracketFormat(1, "Single elimination");
		await eventEdit.setBracketFormat(2, "Swiss");
		await eventEdit.setBracketFormat(3, "Swiss");

		await eventEdit.save();

		const seeds = new TournamentSeedsPage(page);
		await seeds.goto(tournament.id);
		await seeds.openStartingBracketsDialog();

		for (let i = 0; i < 16; i++) {
			let bracketName: string;
			if (i < 4) {
				bracketName = "Groups stage";
			} else if (i < 8) {
				bracketName = "Great White";
			} else if (i < 12) {
				bracketName = "Hammerhead";
			} else {
				bracketName = "Mako";
			}

			await seeds.setStartingBracket(i, bracketName);
		}

		await seeds.saveStartingBrackets();

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		for (const bracketName of [
			"Groups stage",
			"Great White",
			"Hammerhead",
			"Mako",
		]) {
			await brackets.selectBracket(bracketName);
			await isNotVisible(brackets.locators.matches);
			await brackets.finalize();
			// a bracket not started has no matches to open
			await expect(brackets.locators.matches.first()).toBeVisible();
		}
	});

	test("offers check out until the team's starting bracket starts and drop out after", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: TWO_STARTING_BRACKETS,
			mapPoolMaps: TO_MAP_POOL,
		});
		const teams = await createTeams(
			factories,
			tournament.id,
			[0, 0, 0, 0, 1, 1, 1, 1].map((startingBracketIdx) => ({
				startingBracketIdx,
			})),
		);
		await factories.TournamentFactory.startBracket(tournament.id, {
			bracketIdx: 0,
		});

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id, 1);
		await expect(brackets.bracketTeamName("Team 5")).toBeVisible();

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		await admin.openTeamActions(teams[0].id);
		await expect(admin.teamActionsMenuItem("Drop out")).toBeVisible();
		await expect(admin.teamActionsMenuItem(/^Check out/)).toHaveCount(0);

		await admin.goto(tournament.id);
		await admin.openTeamActions(teams[4].id);
		await expect(admin.teamActionsMenuItem(/^Check out/)).toBeVisible();
		await expect(admin.teamActionsMenuItem("Drop out")).toHaveCount(0);

		await admin.goto(tournament.id);
		await admin.checkStartedTeamOut(teams[4].id);

		await expect(admin.teamRow(teams[4].id)).toHaveCount(0);

		await brackets.goto(tournament.id, 1);
		await expect(brackets.bracketTeamName("Team 6")).toBeVisible();
		await expect(brackets.bracketTeamName("Team 5")).toHaveCount(0);
	});

	test("starts a starting bracket with the maps prepared for another starting bracket", async ({
		page,
		factories,
	}) => {
		const [division1, division2] = TWO_STARTING_BRACKETS;
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			// maps can only be prepared for a bracket that can't be started yet
			bracketProgression: [
				division1,
				{
					...division2,
					startTime: dateToDatabaseTimestamp(addHours(new Date(), 1)),
				},
			],
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(
			factories,
			tournament.id,
			[0, 0, 0, 0, 1, 1, 1, 1].map((startingBracketIdx) => ({
				startingBracketIdx,
			})),
		);

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id, 1);

		const prepareDialog = await brackets.openPrepareMapsDialog();
		await prepareDialog.confirm();

		await brackets.goto(tournament.id, 1);
		await expect(brackets.locators.preparedMapsCheckIcon).toBeVisible();

		await brackets.goto(tournament.id, 0);

		const startDialog = await brackets.openFinalizeDialog();
		await expect(startDialog.locators.preparedByText).toBeVisible();
		await startDialog.confirm();

		await expect(brackets.locators.matches.first()).toBeVisible();
	});

	test("plays out a redemption bracket set up in the tournament creation form", async ({
		page,
		factories,
	}) => {
		const organizer = await factories.UserFactory.create(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});

		await impersonate(page, organizer.id);

		const newTournament = new CalendarNewEventPage(page);
		await newTournament.gotoNewTournament();

		await newTournament.form.fill("name", "Redemption Arc");
		// start time in the past so the brackets can be started right away
		await newTournament.setFirstDate(subMinutes(new Date(), 30));

		await newTournament.goToStep("maps");
		await newTournament.form.checkItems("mapPickingStyle", ["TO"]);
		await newTournament.pasteMapPool(MapPool.SZ);

		// groups of 4: top 2 advance to the finals directly, 3rd placers get
		// another shot at the last finals spot through the redemption bracket
		await newTournament.renameBracket(0, "Groups");
		await newTournament.setBracketFormat(0, "Round robin");
		await newTournament.addFollowUpBracket({
			name: "Redemption",
			format: "Single elimination",
			placements: [3],
		});
		await newTournament.addFollowUpBracket({
			name: "Finals",
			format: "Single elimination",
			placements: [1, 2],
		});
		await newTournament.connect(1, 2, [1]);

		await newTournament.save();

		const tournamentId = await new TournamentPage(page).landedTournamentId();

		const teams = await createTeams(factories, tournamentId, teamSeeds(8));
		await factories.TournamentFactory.playOut(tournamentId, 0);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournamentId);

		// the finals can not be started before the redemption bracket has been played out
		await brackets.selectBracket("Finals");
		await brackets.openTeamsStatus();
		await expect(brackets.locators.teamsPendingFromSourcesText).toBeVisible();
		await brackets.closeTeamsStatus();
		await isNotVisible(brackets.locators.finalizeBracketButton);

		await brackets.selectBracket("Redemption");
		await brackets.finalize();
		await expect(brackets.locators.matches.first()).toBeVisible();

		// both groups' 3rd placers play each other for the last spot
		const [redemptionFinal] =
			await factories.TournamentFactory.playMatches(tournamentId);
		const redemptionWinner = `Team ${teams.findIndex((team) => team.id === redemptionFinal.winnerTeamId) + 1}`;

		await brackets.goto(tournamentId);
		await brackets.selectBracket("Finals");
		await brackets.openTeamsStatus();
		await expect(brackets.teamsStatusText("5 teams")).toBeVisible();
		await isNotVisible(brackets.locators.teamsPendingFromSourcesText);
		await brackets.closeTeamsStatus();
		await brackets.finalize();

		// the redemption bracket's winner took the last spot in the finals
		await expect(brackets.locators.matches.first()).toBeVisible();
		await expect(
			brackets.bracketTeamName(redemptionWinner).first(),
		).toBeVisible();
	});

	test("prepares maps (including third place match linking)", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: SOS_BRACKETS,
			mapPoolMaps: TO_MAP_POOL,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));

		await impersonate(page);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		await brackets.selectBracket("Great White");

		const prepareDialog = await brackets.openPrepareMapsDialog();
		await prepareDialog.setExpectedTeams(8);
		await prepareDialog.confirm();

		await brackets.goto(tournament.id);
		await brackets.selectBracket("Great White");

		await expect(brackets.locators.preparedMapsCheckIcon).toBeVisible();

		// we did not prepare maps for group stage
		await brackets.selectBracket("Groups stage");

		await isNotVisible(brackets.locators.preparedMapsCheckIcon);

		// reuses the maps prepared for Great White
		await brackets.selectBracket("Hammerhead");

		await expect(brackets.locators.preparedMapsCheckIcon).toBeVisible();

		await brackets.selectBracket("Great White");

		const unlinkDialog = await brackets.openPrepareMapsDialog();
		await unlinkDialog.unlinkFinalsThirdPlaceMatch();
		await unlinkDialog.increaseMapCount("last");
		await unlinkDialog.confirm();

		await brackets.goto(tournament.id);
		await brackets.selectBracket("Great White");

		const relinkDialog = await brackets.openPrepareMapsDialog();

		// linking is offered again since the finals and third place match maps now differ
		await expect(relinkDialog.locators.linkFinalsButton).toBeVisible();
	});
});

/**
 * What is off about a follow-up bracket's first round `lineup` given the `groups` its teams placed in, nothing when
 * seeded as it should be:
 * - with G groups feeding the bracket, every aligned section of G consecutive round 1 slots (a quarter of
 *   16 teams from 4 groups) holds one team from each group, so group rivals can't rematch until the last log2(G) rounds
 * - group placements still decide the seeds: every round 1 match pits a placement tier against its mirror
 *   (1st vs 4th, 2nd vs 3rd when four advance) and the two best group winners can only meet in the finals
 */
function seedingFlaws(lineup: string[], groups: string[][]) {
	const flaws: string[] = [];
	const groupIndexOf = (teamName: string) =>
		groups.findIndex((group) => group.includes(teamName));
	const tierOf = (teamName: string) =>
		groups[groupIndexOf(teamName)]?.indexOf(teamName) + 1;

	if (lineup.length !== groups.flat().length) {
		return [`${lineup.length} slots for ${groups.flat().length} teams`];
	}

	for (let i = 0; i < lineup.length; i += groups.length) {
		const section = lineup.slice(i, i + groups.length);
		if (new Set(section.map(groupIndexOf)).size !== groups.length) {
			flaws.push(`group rivals share the section ${section.join(", ")}`);
		}
	}

	const tiersPerGroup = lineup.length / groups.length;
	for (let i = 0; i < lineup.length; i += 2) {
		if (tierOf(lineup[i]) + tierOf(lineup[i + 1]) !== tiersPerGroup + 1) {
			flaws.push(`${lineup[i]} vs ${lineup[i + 1]} is not a mirrored match up`);
		}
	}

	// the factory plays higher seeds to a win, so Teams 1 & 2 top their groups
	// with the best records overall
	if (
		!lineup.slice(0, lineup.length / 2).includes("Team 1") ||
		!lineup.slice(lineup.length / 2).includes("Team 2")
	) {
		flaws.push("Team 1 and Team 2 are not in opposite halves");
	}

	return flaws;
}
