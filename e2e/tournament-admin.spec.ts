import * as fs from "node:fs/promises";
import { addMinutes, subDays } from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import type { TournamentMapPickingStyle } from "~/features/tournament/tournament-constants";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { validCounterpickMaps } from "./helpers/counterpick-map-pool";
import type { Factories } from "./helpers/factories";
import { expect, impersonate, test } from "./helpers/playwright";
import {
	createTeams,
	RR_TO_SE,
	RR_TO_SE_WITH_UNDERGROUND,
	startedTournamentTimes,
	teamSeeds,
} from "./helpers/tournament";
import { TournamentAdminAuditPage } from "./pages/tournament/tournament-admin-audit-page";
import { TournamentAdminBoardPage } from "./pages/tournament/tournament-admin-board-page";
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentAdminRegistrationPage } from "./pages/tournament/tournament-admin-registration-page";
import { TournamentAdminStationsPage } from "./pages/tournament/tournament-admin-stations-page";
import { TournamentAdminStreamPage } from "./pages/tournament/tournament-admin-stream-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentTeamPage } from "./pages/tournament/tournament-team-page";
import { TournamentTeamsPage } from "./pages/tournament/tournament-teams-page";

const ROSTER_SIZE = 4;
const CAPTAIN_DISCORD_ID = "1234567890123456789";
/** Stage above the ones the counterpick picking helper uses, so swapping to it is always a change. */
const REPLACEMENT_STAGE_ID = 17;

test.describe("Tournament admin team management", () => {
	test("edits a registration, checks a team in and out, unregisters it and records it in the audit log", async ({
		page,
		factories,
	}) => {
		// an established organization's tournament, so its captain's tournament name
		// can be set as part of the edit
		const tournament = await createTournament(factories, {
			establishedOrganization: true,
		});
		const roster = await factories.UserFactory.createMany(ROSTER_SIZE);
		const team = await factories.TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: pickUpTeam("Original Team"),
			memberUserIds: roster.map((user) => user.id),
		});

		await impersonate(page, NZAP_TEST_ID);

		const registration = new TournamentAdminRegistrationPage(page);
		await registration.gotoEdit(tournament.id, team.id);
		await expect(registration.locators.editHeading).toBeVisible();

		await registration.form.fill("pickUpName", "Renamed Team");
		await registration.setTournamentName(0, "Riko");
		await registration.save();

		// back on the team list, the rename is reflected
		const admin = new TournamentAdminPage(page);
		await expect(admin.locators.searchInput).toBeVisible();
		await expect(admin.teamName("Renamed Team")).toBeVisible();

		// the captain is shown under the name the organizer gave them
		const teamPage = new TournamentTeamPage(page);
		await teamPage.goto(tournament.id, team.id);
		await expect(teamPage.locators.memberNames.first()).toHaveText("Riko");

		await admin.goto(tournament.id);
		await admin.checkTeamIn(0);
		await admin.checkTeamOut(0);

		await admin.unregisterTeam(0);
		await expect(admin.locators.unregisterDialogHeading).toBeVisible();
		await admin.confirmUnregister();

		const audit = new TournamentAdminAuditPage(page);
		await audit.goto(tournament.id);
		await expect(audit.eventCell("Team checked in")).toBeVisible();
		await expect(audit.eventCell("Team checked out")).toBeVisible();
		await expect(audit.eventCell("Team unregistered")).toBeVisible();
		await expect(audit.eventCell("Tournament name changed")).toBeVisible();
	});

	test("adds a new team and records it in the audit log", async ({
		page,
		factories,
	}) => {
		const tournament = await createTournament(factories);
		const player = await factories.UserFactory.create({
			defaultName: "Rostered Riko",
		});

		await impersonate(page, NZAP_TEST_ID);

		const registration = new TournamentAdminRegistrationPage(page);
		await registration.gotoNew(tournament.id);
		await expect(registration.locators.addHeading).toBeVisible();

		await registration.form.fill("pickUpName", "Panda Squad");
		await registration.selectPlayer("Rostered Riko");
		await registration.selectCaptain(player.id);
		await registration.save();

		const admin = new TournamentAdminPage(page);
		await expect(admin.teamName("Panda Squad")).toBeVisible();

		const audit = new TournamentAdminAuditPage(page);
		await audit.goto(tournament.id);
		await expect(audit.eventCell("Team registered")).toBeVisible();
	});

	test("fills a test tournament with fake teams, starts its bracket and reports a match", async ({
		page,
		factories,
	}) => {
		await factories.UserFactory.createFakePlayerPool();
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
			startTimes: startedTournamentTimes(),
			mapPickingStyle: "AUTO",
			isTest: true,
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		await admin.addFakeTeams(4);
		await expect(admin.locators.teamRows).toHaveCount(4);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await brackets.finalize();

		const match = await brackets.openMatch(1);
		await match.openTab("action");
		// teams picking their maps play best of fives by default
		await match.reportResult({ mapsToReport: 3 });
		await match.backToBracket();
		await expect(brackets.matchScores(1)).toHaveText(["3", "0"]);
	});

	test("deletes all fake teams of a test tournament, keeping the real one", async ({
		page,
		factories,
	}) => {
		await factories.UserFactory.createFakePlayerPool();
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
			startTimes: [dateToDatabaseTimestamp(addMinutes(new Date(), 30))],
			isTest: true,
		});
		const roster = await factories.UserFactory.createMany(ROSTER_SIZE);
		await factories.TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: pickUpTeam("Real Team"),
			memberUserIds: roster.map((user) => user.id),
		});
		await factories.TournamentTeamFactory.createFakeTeams({
			tournamentId: tournament.id,
			count: 3,
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		await expect(admin.locators.teamRows).toHaveCount(4);

		await admin.deleteFakeTeams();
		await expect(admin.locators.teamRows).toHaveCount(1);
		await expect(admin.teamName("Real Team")).toBeVisible();
	});

	test("imports a roster from another tournament and registers it", async ({
		page,
		factories,
	}) => {
		const tournament = await createTournament(factories);

		// the tournament search of the import dialog only finds past tournaments
		const pastTournament = await factories.TournamentFactory.create({
			name: "Paddling Pool 253",
			authorId: NZAP_TEST_ID,
			startTimes: [dateToDatabaseTimestamp(subDays(new Date(), 2))],
		});
		const importedRosterNames = Array.from(
			{ length: ROSTER_SIZE },
			(_, i) => `Imported Player ${i + 1}`,
		);
		const importedRoster = await factories.UserFactory.createMany(
			ROSTER_SIZE,
			(i) => ({ defaultName: importedRosterNames[i] }),
		);
		await factories.TournamentTeamFactory.create({
			tournamentId: pastTournament.id,
			team: pickUpTeam("Imported Legends"),
			memberUserIds: importedRoster.map((user) => user.id),
		});

		await impersonate(page, NZAP_TEST_ID);

		const registration = new TournamentAdminRegistrationPage(page);
		await registration.gotoNew(tournament.id);
		await expect(registration.locators.addHeading).toBeVisible();

		await registration.openImportDialog();
		await expect(registration.locators.importDialogHeading).toBeVisible();

		await registration.importFirstTeamFrom("Paddling Pool");

		// the dialog closes and the imported roster prefills the form
		await expect(registration.locators.importDialogHeading).toHaveCount(0);
		await expect(registration.locators.teamNameInput).toHaveValue(
			"Imported Legends",
		);
		for (const name of importedRosterNames) {
			await expect(registration.memberWithName(name)).toBeVisible();
		}

		await registration.save();

		const admin = new TournamentAdminPage(page);
		await expect(admin.teamName("Imported Legends")).toBeVisible();

		// the imported team registered with its full roster
		const teamsPage = new TournamentTeamsPage(page);
		await teamsPage.goto(tournament.id);
		await expect(teamsPage.teamNamed("Imported Legends")).toBeVisible();
		for (const name of importedRosterNames) {
			await expect(teamsPage.memberNamed(name)).toBeVisible();
		}
	});

	test("imports the counterpick map pool of a team into a tournament with the same map picking settings but not into one with different settings", async ({
		page,
		factories,
	}) => {
		const tournament = await createTournament(factories, {
			mapPickingStyle: "AUTO",
		});

		const pastTournament = await factories.TournamentFactory.create({
			name: "Counterpick Cup 254",
			authorId: NZAP_TEST_ID,
			mapPickingStyle: "AUTO",
			startTimes: [dateToDatabaseTimestamp(subDays(new Date(), 2))],
		});
		const roster = await factories.UserFactory.createMany(ROSTER_SIZE);
		const importedMaps = validCounterpickMaps();
		await factories.TournamentTeamFactory.create({
			tournamentId: pastTournament.id,
			team: pickUpTeam("Pooled Pandas"),
			memberUserIds: roster.map((user) => user.id),
			mapPool: new MapPool(importedMaps),
		});

		await impersonate(page, NZAP_TEST_ID);

		const registration = new TournamentAdminRegistrationPage(page);
		await registration.gotoNew(tournament.id);
		await registration.openImportDialog();
		await registration.importFirstTeamFrom("Counterpick Cup");

		await expect(registration.locators.importDialogHeading).toHaveCount(0);
		for (const { mode, stageId } of importedMaps) {
			await expect(
				registration.pickedCounterpickMap(mode, stageId),
			).toBeVisible();
		}

		await registration.save();

		const admin = new TournamentAdminPage(page);
		await expect(admin.teamName("Pooled Pandas")).toBeVisible();

		// only Splat Zones with more picks, so the imported pool is not a legal one there
		const splatZonesOnlyTournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
			mapPickingStyle: "AUTO",
			teamPick: { modes: [{ mode: "SZ", count: 6 }], pool: "SENDOUQ" },
			startTimes: [dateToDatabaseTimestamp(addMinutes(new Date(), 30))],
		});

		await registration.gotoNew(splatZonesOnlyTournament.id);
		await registration.openImportDialog();
		await registration.importFirstTeamFrom("Counterpick Cup");

		await expect(registration.locators.teamNameInput).toHaveValue(
			"Pooled Pandas",
		);
		for (const { mode, stageId } of importedMaps.filter(
			(map) => map.mode === "SZ",
		)) {
			await expect(registration.counterpickMap(mode, stageId)).toBeVisible();
			await expect(
				registration.pickedCounterpickMap(mode, stageId),
			).toHaveCount(0);
		}
	});

	test("sets the counterpick map pool of a team that has none, rejects an incomplete edit to it and then edits it", async ({
		page,
		factories,
	}) => {
		// teams pre-pick their maps, so the registration form has a map pool to edit
		const tournament = await createTournament(factories, {
			mapPickingStyle: "AUTO",
		});
		const roster = await factories.UserFactory.createMany(ROSTER_SIZE);
		const team = await factories.TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: pickUpTeam("Poolless Pandas"),
			memberUserIds: roster.map((user) => user.id),
		});

		await impersonate(page, NZAP_TEST_ID);

		const registration = new TournamentAdminRegistrationPage(page);
		await registration.gotoEdit(tournament.id, team.id);
		await expect(registration.locators.editHeading).toBeVisible();

		const picked = await registration.pickCounterpickMaps();
		await registration.save();

		const admin = new TournamentAdminPage(page);
		await expect(admin.locators.searchInput).toBeVisible();

		const teamPage = new TournamentTeamPage(page);
		await teamPage.goto(tournament.id, team.id);
		for (const { mode, stageId } of picked) {
			await expect(teamPage.mapPoolStage(mode, stageId)).toBeVisible();
		}

		// a pool left incomplete is rejected instead of overwriting the saved one
		const [replaced] = picked;
		await registration.gotoEdit(tournament.id, team.id);
		await expect(
			registration.pickedCounterpickMap(replaced.mode, replaced.stageId),
		).toBeVisible();
		await registration.unpickCounterpickMap(replaced.mode, replaced.stageId);
		await registration.save();
		await expect(registration.locators.invalidMapPoolError).toBeVisible();

		await teamPage.goto(tournament.id, team.id);
		await expect(
			teamPage.mapPoolStage(replaced.mode, replaced.stageId),
		).toBeVisible();

		// swapping one of the picked maps for another is reflected on the team page
		await registration.gotoEdit(tournament.id, team.id);
		await registration.unpickCounterpickMap(replaced.mode, replaced.stageId);
		await registration.pickCounterpickMap(replaced.mode, REPLACEMENT_STAGE_ID);
		await registration.save();

		await expect(admin.locators.searchInput).toBeVisible();

		await teamPage.goto(tournament.id, team.id);
		await expect(
			teamPage.mapPoolStage(replaced.mode, REPLACEMENT_STAGE_ID),
		).toBeVisible();
		await expect(
			teamPage.mapPoolStage(replaced.mode, replaced.stageId),
		).toHaveCount(0);
	});

	test("exports the team list", async ({ page, factories }) => {
		const tournament = await createTournament(factories);
		const roster = await factories.UserFactory.createMany(ROSTER_SIZE);
		await factories.TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: pickUpTeam("Alpha Squad"),
			memberUserIds: roster.map((user) => user.id),
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);

		await admin.openExportDialog();
		await expect(admin.locators.exportDialogHeading).toBeVisible();

		const download = await admin.downloadExport();

		expect(download.suggestedFilename()).toBe("participants.txt");

		const content = await fs.readFile(await download.path(), "utf-8");
		expect(content).toContain("Alpha Squad");
	});

	test("filters the team list by name and by captain Discord id", async ({
		page,
		factories,
	}) => {
		const tournament = await createTournament(factories);
		const captain = await factories.UserFactory.create({
			discordId: CAPTAIN_DISCORD_ID,
		});
		const alphaRest = await factories.UserFactory.createMany(ROSTER_SIZE - 1);
		await factories.TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: pickUpTeam("Alpha Squad"),
			memberUserIds: [captain.id, ...alphaRest.map((user) => user.id)],
		});
		const bravoRoster = await factories.UserFactory.createMany(ROSTER_SIZE);
		await factories.TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: pickUpTeam("Bravo Squad"),
			memberUserIds: bravoRoster.map((user) => user.id),
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);

		// the captain is on no other team, so their team name + discord id both single it out
		await admin.searchTeams("Alpha Squad");
		await expect(admin.locators.teamRows).toHaveCount(1);
		await expect(admin.locators.teamNames.first()).toHaveText("Alpha Squad");

		await admin.searchTeams(CAPTAIN_DISCORD_ID);
		await expect(admin.locators.teamRows).toHaveCount(1);
		await expect(admin.locators.teamNames.first()).toHaveText("Alpha Squad");

		await admin.searchTeams("zzz-no-such-team-zzz");
		await expect(admin.locators.noSearchResultsText).toBeVisible();
	});
});

test.describe("Tournament admin bracket progression editing", () => {
	test("edits an unstarted follow-up bracket while the started bracket stays locked", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
			startTimes: startedTournamentTimes(),
			bracketProgression: RR_TO_SE,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		await factories.TournamentFactory.startBracket(tournament.id);

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		await admin.openBrackets();

		// the started groups stage is locked and can not be removed
		await expect(admin.locators.bracketNameInputs.first()).toBeDisabled();
		await expect(admin.locators.bracketNameInputs.nth(1)).toBeEnabled();
		await expect(admin.locators.removeBracketButtons.first()).toBeDisabled();
		await expect(admin.locators.removeBracketButtons.nth(1)).toBeEnabled();

		await admin.renameBracket(1, "Top Cut");
		await admin.saveProgression();

		await admin.goto(tournament.id);
		await admin.openBrackets();
		await expect(admin.locators.bracketNameInputs.nth(1)).toHaveValue(
			"Top Cut",
		);
	});
});

test.describe("Tournament admin bracket order", () => {
	test("drags a bracket to the front and the bracket tabs follow", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
			startTimes: [dateToDatabaseTimestamp(addMinutes(new Date(), 30))],
			bracketProgression: RR_TO_SE_WITH_UNDERGROUND,
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		await admin.openBrackets();

		await expect(admin.locators.saveBracketOrderButton).toBeDisabled();
		await admin.dragBracket({
			from: "Underground bracket",
			to: "Groups stage",
		});
		await expect(admin.locators.bracketOrderItems).toHaveText([
			"Underground bracket",
			"Groups stage",
			"Final stage",
		]);
		await admin.saveBracketOrder();
		await expect(admin.locators.saveBracketOrderButton).toBeDisabled();

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await expect(brackets.locators.bracketTabs).toHaveText([
			/Underground/,
			/Groups stage/,
			/Final stage/,
		]);
	});
});

test.describe("Tournament admin LAN stations", () => {
	test("adds stations, removes them down to one and then none", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
		});
		await factories.CalendarEventVenueFactory.create({
			eventId: tournament.eventId,
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		const stations = await admin.openStations();

		await expect(stations.locators.autoAssignSwitch).toBeChecked();
		await stations.fillStation(0, {
			name: "Main stage",
			locationNote: "On stage",
		});
		await stations.addStation();
		await stations.fillStation(1, { name: "Station 1" });
		await stations.addStation();
		await stations.fillStation(2, { name: "Station 2" });
		await stations.save();

		await stations.goto(tournament.id);
		await expect(stations.locators.nameInputs).toHaveCount(3);
		await expect(stations.locators.nameInputs.nth(0)).toHaveValue("Main stage");
		await expect(stations.locators.locationNoteInputs.nth(0)).toHaveValue(
			"On stage",
		);
		await expect(stations.locators.nameInputs.nth(1)).toHaveValue("Station 1");

		await stations.removeStation(0);
		await stations.save();

		await stations.goto(tournament.id);
		await expect(stations.locators.nameInputs).toHaveCount(2);
		await expect(stations.locators.nameInputs.nth(0)).toHaveValue("Station 1");

		await stations.removeStation(0);
		await stations.save();

		await stations.goto(tournament.id);
		await expect(stations.locators.nameInputs).toHaveCount(1);
		await expect(stations.locators.nameInputs.nth(0)).toHaveValue("Station 2");

		await stations.removeStation(0);
		await stations.save();

		await stations.goto(tournament.id);
		await expect(stations.locators.nameInputs).toHaveCount(1);
		await expect(stations.locators.nameInputs.nth(0)).toHaveValue("");
	});

	test("asks before deleting a station with a match queued on it, which goes back to Waiting", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
		});
		await factories.CalendarEventVenueFactory.create({
			eventId: tournament.eventId,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		const station1 = await factories.TournamentStationFactory.create({
			tournamentId: tournament.id,
			name: "Station 1",
			autoAssign: false,
		});
		const station2 = await factories.TournamentStationFactory.create({
			tournamentId: tournament.id,
			name: "Station 2",
			autoAssign: false,
		});
		const [first] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		await factories.TournamentMatchStationFactory.create({
			matchId: first.id,
			stationId: station1.id,
		});

		await impersonate(page, NZAP_TEST_ID);
		const stations = new TournamentAdminStationsPage(page);
		await stations.goto(tournament.id);

		await stations.removeStation(0);
		await stations.saveConfirmingDelete();

		const board = new TournamentAdminBoardPage(page);
		await board.goto(tournament.id);
		await expect(board.lane(station2.id)).toBeVisible();
		await expect(
			board.lane(null).getByTestId(`board-match-${first.id}`),
		).toBeVisible();
	});

	test("links a station to a cast account, its board column then being the account's stream queue", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
		});
		await factories.CalendarEventVenueFactory.create({
			eventId: tournament.eventId,
		});
		await factories.TournamentFactory.addCastAccount({
			tournamentId: tournament.id,
			twitchAccount: "lan_cast",
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		const mainStage = await factories.TournamentStationFactory.create({
			tournamentId: tournament.id,
			name: "Main stage",
			autoAssign: false,
		});
		await factories.TournamentStationFactory.create({
			tournamentId: tournament.id,
			name: "Station 1",
			autoAssign: false,
		});
		const [first, second] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);

		await impersonate(page, NZAP_TEST_ID);
		const stations = new TournamentAdminStationsPage(page);
		await stations.goto(tournament.id);
		await stations.linkCastAccount(0, "lan_cast (Twitch)");
		await stations.save();

		const board = new TournamentAdminBoardPage(page);
		await board.goto(tournament.id);
		await expect(board.lane(mainStage.id)).toContainText(
			"Plays the stream queue of lan_cast",
		);
		await board.moveMatch(first.id, mainStage.id);
		await board.moveMatch(second.id, mainStage.id);
		await expect(
			board.lane(mainStage.id).getByTestId(`board-match-${first.id}`),
		).toContainText("Now");

		// the match the station plays is on stream by itself, and stays until it ends
		const stream = new TournamentAdminStreamPage(page);
		await stream.goto(tournament.id);
		await expect(
			stream.queue("lan_cast").getByTestId("stream-station-note"),
		).toContainText("Played on Main stage");
		await expect(stream.onStreamEntry("lan_cast")).toBeVisible();
		await expect(stream.entries("lan_cast")).toHaveCount(1);
		await expect(stream.nextMatchButton("lan_cast")).toBeHidden();
		await expect(
			stream.onStreamEntry("lan_cast").getByTestId("on-stream-actions-button"),
		).toBeHidden();

		// only the board takes it off the station, after a confirmation: the next match then goes on stream
		await board.goto(tournament.id);
		await board.moveMatchConfirming(first.id, null);
		await expect(
			board.lane(null).getByTestId(`board-match-${first.id}`),
		).toBeVisible();
		await expect(
			board
				.lane(mainStage.id)
				.getByTestId(`board-match-${second.id}`)
				.getByTestId("board-match-on-stream"),
		).toBeVisible();
	});

	test("moves matches on the stations board, read-only for a pool captain", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
		});
		await factories.CalendarEventVenueFactory.create({
			eventId: tournament.eventId,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		const station1 = await factories.TournamentStationFactory.create({
			tournamentId: tournament.id,
			name: "Station 1",
		});
		const station2 = await factories.TournamentStationFactory.create({
			tournamentId: tournament.id,
			name: "Station 2",
		});
		const [first, second, final] =
			await factories.TournamentFactory.startBracket(tournament.id);
		await factories.TournamentMatchStationFactory.create({
			matchId: first.id,
			stationId: station1.id,
		});
		await factories.TournamentMatchStationFactory.create({
			matchId: final.id,
			stationId: station1.id,
		});
		const poolCaptain = await factories.UserFactory.create();
		await factories.TournamentStaffFactory.create({
			tournamentId: tournament.id,
			userId: poolCaptain.id,
			role: "POOL_CAPTAIN",
		});

		await impersonate(page, NZAP_TEST_ID);
		const board = new TournamentAdminBoardPage(page);
		await board.goto(tournament.id);

		await expect(
			board.lane(station1.id).getByTestId(`board-match-${first.id}`),
		).toContainText("Now");
		await expect(
			board.lane(station1.id).getByTestId(`board-match-${final.id}`),
		).toContainText("Next");
		await expect(
			board.lane(null).getByTestId(`board-match-${second.id}`),
		).toBeVisible();

		await board.dragMatch(second.id, station2.id);
		await board.moveMatch(first.id, null);

		await board.goto(tournament.id);
		await expect(
			board.lane(station2.id).getByTestId(`board-match-${second.id}`),
		).toContainText("Now");
		await expect(board.autoAssignedButton(second.id)).toHaveCount(0);
		await expect(
			board.lane(null).getByTestId(`board-match-${first.id}`),
		).toContainText("Held");
		// teams still unknown, so not Now but Next
		await expect(
			board.lane(station1.id).getByTestId(`board-match-${final.id}`),
		).toContainText("Next");
		await expect(board.lane(station2.id)).not.toContainText("Next");

		const audit = new TournamentAdminAuditPage(page);
		await audit.goto(tournament.id);
		await expect(audit.eventCell("Semis 2: Waiting → Station 2")).toBeVisible();
		await expect(audit.eventCell("Semis 1: Station 1 → Waiting")).toBeVisible();

		await impersonate(page, poolCaptain.id);
		await board.goto(tournament.id);

		await expect(board.locators.readOnlyNotice).toBeVisible();
		await expect(board.match(second.id)).toBeVisible();
		await expect(board.locators.moveButtons).toHaveCount(0);
	});

	test("auto-assigns playable matches to the stations added", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
		});
		await factories.CalendarEventVenueFactory.create({
			eventId: tournament.eventId,
		});
		await createTeams(factories, tournament.id, teamSeeds(4));
		const [first, second] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);

		await impersonate(page, NZAP_TEST_ID);
		const board = new TournamentAdminBoardPage(page);
		await board.goto(tournament.id);
		await expect(board.locators.noStationsNotice).toBeVisible();

		const stations = new TournamentAdminStationsPage(page);
		await stations.goto(tournament.id);
		await stations.fillStation(0, { name: "Main stage" });
		await stations.save();

		await board.goto(tournament.id);
		await expect(board.match(first.id)).toContainText("Now");
		await expect(
			board.lane(null).getByTestId(`board-match-${second.id}`),
		).toBeVisible();
		await board.autoAssignedButton(first.id).click();
		await expect(board.locators.autoAssignedExplanation).toBeVisible();

		await stations.goto(tournament.id);
		await stations.addStation();
		await stations.fillStation(1, { name: "Station 2" });
		await stations.save();

		await board.goto(tournament.id);
		await expect(board.match(first.id)).toContainText("Now");
		await expect(board.match(second.id)).toContainText("Now");
		await expect(board.lane(null)).toContainText("No matches");
	});

	test("hides the Stations tab of an online tournament", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);

		await expect(admin.adminTab("Staff")).toBeVisible();
		await expect(admin.adminTab("Stations")).toHaveCount(0);
	});
});

/** A tournament whose check-in window is open but that has not started. */
async function createTournament(
	factories: Factories,
	{
		establishedOrganization = false,
		mapPickingStyle,
	}: {
		establishedOrganization?: boolean;
		mapPickingStyle?: TournamentMapPickingStyle;
	} = {},
) {
	const organization = establishedOrganization
		? await factories.TournamentOrganizationFactory.create(
				{ ownerId: NZAP_TEST_ID },
				{ isEstablished: true },
			)
		: null;

	return factories.TournamentFactory.create({
		authorId: NZAP_TEST_ID,
		organizationId: organization?.id ?? null,
		startTimes: [dateToDatabaseTimestamp(addMinutes(new Date(), 30))],
		// spread so the factory's own default is not overwritten with undefined
		...(mapPickingStyle ? { mapPickingStyle } : {}),
	});
}

function pickUpTeam(name: string) {
	return { name, prefersNotToHost: 0 as const, teamId: null };
}
