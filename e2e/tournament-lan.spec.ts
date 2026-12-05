import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { expect, impersonate, test } from "./helpers/playwright";
import {
	createLanTournament,
	startedTournamentTimes,
} from "./helpers/tournament";
import { AdminActionsPage } from "./pages/admin/admin-actions-page";
import { CalendarNewEventPage } from "./pages/calendar/calendar-new-event-page";
import { NotificationPopover } from "./pages/layout/notification-popover";
import { TopRightButtons } from "./pages/layout/top-right-buttons";
import { TournamentAdminBoardPage } from "./pages/tournament/tournament-admin-board-page";
import { TournamentAdminRegistrationPage } from "./pages/tournament/tournament-admin-registration-page";
import { TournamentAdminStationsPage } from "./pages/tournament/tournament-admin-stations-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentInfoPage } from "./pages/tournament/tournament-info-page";
import { TournamentMatchPage } from "./pages/tournament/tournament-match-page";
import { TournamentPage } from "./pages/tournament/tournament-page";
import { TournamentStationsDisplayPage } from "./pages/tournament/tournament-stations-display-page";
import { TournamentTeamsPage } from "./pages/tournament/tournament-teams-page";
import { UserCard } from "./pages/user/user-card";
import { UserPage } from "./pages/user/user-page";

test.describe("LAN tournament", () => {
	// the venue is in Austin, so the form tells a viewer elsewhere its times are in the venue's zone
	test.use({ timezoneId: "Europe/Helsinki" });

	test("creates a LAN tournament at a venue, its start time entered and shown in venue time", async ({
		page,
		factories,
	}) => {
		const organizer = await factories.UserFactory.create(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});
		await impersonate(page, organizer.id);

		const newTournament = new CalendarNewEventPage(page);
		await newTournament.gotoNewTournament();

		await newTournament.form.fill("name", "Austin LAN");
		await newTournament.form.fill("discordInviteCode", "test-invite");
		await newTournament.form.check("isLan");
		await newTournament.pickVenue("Austin Convention Center");

		await expect(newTournament.locators.venueNameInput).toHaveValue(
			"Austin Convention Center",
		);
		await expect(newTournament.locators.venueTimezoneSelect).toContainText(
			"America/Chicago",
		);
		await expect(newTournament.locators.venueTimeNotice).toBeVisible();

		// entered as the venue's wall clock
		const venueDay = addDays(new Date(), 30);
		const venueMorning = [
			venueDay.getFullYear(),
			venueDay.getMonth(),
			venueDay.getDate(),
			10,
			0,
		] as const;
		await newTournament.setFirstDate(new Date(...venueMorning));

		await newTournament.goToStep("maps");
		await newTournament.form.checkItems("mapPickingStyle", ["TO"]);
		await newTournament.pickMapPool([
			{ stage: "Scorch Gorge", mode: "Splat Zones" },
		]);
		await newTournament.save();

		const tournamentId = await new TournamentPage(page).landedTournamentId();

		const info = new TournamentInfoPage(page);
		await info.goto(tournamentId);

		const startsAt = new Date(
			new TZDate(...venueMorning, "America/Chicago").getTime(),
		);
		await expect(info.startTime(startsAt).first()).toContainText(
			/10:00( AM)? local/,
		);
		await expect(info.venueName("Austin Convention Center")).toBeVisible();
		await expect(info.locators.openInMapsLink).toBeVisible();
	});

	test("edits a LAN tournament's venue, the LAN switch locked after creation and a timezone change warned about", async ({
		page,
		factories,
	}) => {
		const organizer = await factories.UserFactory.create(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});
		const tournament = await factories.TournamentFactory.create({
			authorId: organizer.id,
		});
		await factories.CalendarEventVenueFactory.create({
			eventId: tournament.eventId,
			...factories.CalendarEventVenueFactory.placeIn("Austin"),
		});
		await impersonate(page, organizer.id);

		const editTournament = new CalendarNewEventPage(page);
		await editTournament.gotoEditTournament(tournament.eventId);

		await expect(editTournament.locators.venueNameInput).toHaveValue(
			"Austin Convention Center",
		);
		await expect(editTournament.locators.lanSwitch).toHaveCount(0);

		// the times keep their wall clock, so another zone moves them
		await expect(
			editTournament.locators.venueTimeZoneChangedWarning,
		).toHaveCount(0);
		await editTournament.form.select("venueTimezone", "Asia/Tokyo");
		await expect(
			editTournament.locators.venueTimeZoneChangedWarning,
		).toBeVisible();
		await editTournament.form.select("venueTimezone", "America/Chicago");
		await expect(
			editTournament.locators.venueTimeZoneChangedWarning,
		).toHaveCount(0);

		await editTournament.form.fill("venueName", "Hilton Ballroom B");
		// the factory's tournament has no map pool, which the form requires
		await editTournament.goToStep("maps");
		await editTournament.pickMapPool([
			{ stage: "Scorch Gorge", mode: "Splat Zones" },
		]);
		await editTournament.save();

		const info = new TournamentInfoPage(page);
		await info.goto(tournament.id);
		await expect(info.venueName("Hilton Ballroom B")).toBeVisible();
	});

	test("lets a pool captain report scores and see the stations board only", async ({
		page,
		factories,
	}) => {
		const {
			tournament,
			stations: [station],
			matches: [semifinal],
		} = await createLanTournament(factories, { stations: [{}] });
		await factories.TournamentMatchStationFactory.create({
			matchId: semifinal.id,
			stationId: station.id,
		});
		const poolCaptain = await factories.UserFactory.create();
		await factories.TournamentStaffFactory.create({
			tournamentId: tournament.id,
			userId: poolCaptain.id,
			role: "POOL_CAPTAIN",
		});

		await impersonate(page, poolCaptain.id);

		const tournamentPage = new TournamentPage(page);
		await tournamentPage.goto(tournament.id);
		await tournamentPage.nav.openAdmin();

		const board = new TournamentAdminBoardPage(page);
		await expect(page).toHaveURL(/\/admin\/board$/);
		await expect(board.locators.readOnlyNotice).toBeVisible();
		// the Board tab is their only one, so no tab list
		await expect(board.locators.boardPanel).toBeVisible();
		await expect(board.locators.adminTabs).toHaveCount(0);
		await expect(board.matchInLane(station.id, semifinal.id)).toContainText(
			"Now",
		);
		await expect(board.locators.moveButtons).toHaveCount(0);

		const matchPage = new TournamentMatchPage(page);
		await matchPage.goto({
			tournamentId: tournament.id,
			matchId: semifinal.id,
		});
		await matchPage.openTab("action");
		await matchPage.reportResult({ mapsToReport: 1, setEnds: false });
		await expect(matchPage.score([1, 0])).toBeVisible();

		// the other admin tabs stay organizer only: they send the pool captain out of the admin pages
		await new TournamentAdminStationsPage(page).goto(tournament.id);
		await expect(page).toHaveURL(/\/brackets$/);
		await expect(
			new TournamentBracketsPage(page).locators.bracketsViewer,
		).toBeVisible();
	});

	test("registers a team with a player without an account, whom an admin then gives an account", async ({
		page,
		factories,
	}) => {
		const { tournament } = await createLanTournament(factories, {
			teamCount: 0,
		});
		await factories.UserFactory.create({ defaultName: "Claiming Cleo" });

		await impersonate(page, NZAP_TEST_ID);
		const registration = new TournamentAdminRegistrationPage(page);
		await registration.gotoNew(tournament.id);
		await registration.form.fill("pickUpName", "Walk-in Wahoos");
		await registration.addPlaceholderPlayer("Walk-in Wanda");
		await registration.save();

		const teams = new TournamentTeamsPage(page);
		await teams.goto(tournament.id);
		await expect(teams.teamNamed("Walk-in Wahoos")).toBeVisible();
		await UserCard.open(page, teams.memberNamed("Walk-in Wanda"));
		await new UserCard(page).openUserPage();
		await expect(new UserPage(page).text("Unclaimed player")).toBeVisible();
		const placeholderUserId = Number(page.url().match(/\/u\/(\d+)/)?.[1]);

		await impersonate(page, ADMIN_ID);
		const adminActions = new AdminActionsPage(page);
		await adminActions.goto();
		await adminActions.claimPlaceholder({
			placeholderUserId,
			userName: "Claiming Cleo",
		});

		await teams.goto(tournament.id);
		await expect(teams.memberNamed("Claiming Cleo")).toBeVisible();
		await expect(teams.memberNamed("Walk-in Wanda")).toHaveCount(0);
	});
});

test.describe("LAN tournament stations for players", () => {
	test("shows the match's station and estimated start, without deadlines, on the bracket, match page and header status", async ({
		page,
		factories,
	}) => {
		const {
			tournament,
			teams,
			stations: [station],
			matches: [first, second, final],
		} = await createLanTournament(factories, {
			// running, so the header status shows the match
			startTimes: startedTournamentTimes(),
			stations: [{ locationNote: "North corner", autoAssign: false }, {}],
		});
		for (const match of [first, second]) {
			await factories.TournamentMatchStationFactory.create({
				matchId: match.id,
				stationId: station.id,
			});
		}

		// Team 2 plays one of the semifinals, both queued on Station 1
		await impersonate(page, teams[1].memberUserIds[0]);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await expect(brackets.matchStation(first.id)).toHaveText("1");
		await expect(brackets.matchStation(second.id)).toHaveText("1");
		await expect(brackets.matchStation(final.id)).toHaveCount(0);
		// LAN matches have no deadline
		await expect(brackets.locators.matchTimers).toHaveCount(0);

		const match = new TournamentMatchPage(page);
		await match.goto({ tournamentId: tournament.id, matchId: second.id });
		await expect(match.locators.station).toHaveText("1");
		await expect(match.locators.matchTimer).toHaveCount(0);
		// played after the other semifinal on the same station
		await expect(match.locators.eta).toContainText("min");
		await match.locators.station.click();
		await expect(match.stationLocationNote("North corner")).toBeVisible();

		// first in the station's queue: played now, no countdown
		await match.goto({ tournamentId: tournament.id, matchId: first.id });
		await expect(match.locators.station).toHaveText("1");
		await expect(match.locators.eta).toHaveCount(0);

		const topRight = new TopRightButtons(page);
		await topRight.globalStatus("In match").click();
		await expect(topRight.globalStatusStation).toContainText("Station 1");
		await expect(topRight.globalStatusStation).toContainText("North corner");
	});

	test("notifies the teams of a match put on a station", async ({
		page,
		factories,
	}) => {
		const {
			tournament,
			teams,
			stations: [station],
			matches: [first],
		} = await createLanTournament(factories, {
			stations: [{ locationNote: "North corner", autoAssign: false }, {}],
		});

		await impersonate(page, NZAP_TEST_ID);
		const board = new TournamentAdminBoardPage(page);
		await board.goto(tournament.id);
		await board.moveMatch(first.id, station.id);

		// the top seed plays the first semifinal
		await impersonate(page, teams[0].memberUserIds[0]);
		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		// sent once the match has stayed on the station for a moment, reaching an open page without a reload
		const notifications = new NotificationPopover(page);
		await expect(notifications.locators.bellDot).toBeVisible({
			timeout: 15_000,
		});
		await notifications.open();
		await expect(
			notifications.notification("Station 1 (North corner):"),
		).toBeVisible();
	});
});

test.describe("LAN tournament map preview", () => {
	test("steps through a match's maps in its banner, before and while it's played", async ({
		page,
		factories,
	}) => {
		// every round is SZ on stages 1, 2 and 3
		const {
			tournament,
			matches: [semifinal, , final],
		} = await createLanTournament(factories);

		const match = new TournamentMatchPage(page);
		const { locators } = match;

		// teams not known yet
		await match.goto({ tournamentId: tournament.id, matchId: final.id });
		await expect(locators.stageBanner).toHaveCount(0);
		await expect(locators.previousMapButton).toHaveCount(0);
		await locators.nextMapButton.click();
		await expect(match.bannerMap("SZ", 1)).toBeVisible();
		await expect(locators.mapPreviewLabel).toHaveText("Game 1 · upcoming");
		await expect(locators.previewedMode).toHaveCount(1);
		await locators.nextMapButton.click();
		await locators.nextMapButton.click();
		await expect(match.bannerMap("SZ", 3)).toBeVisible();
		await expect(locators.nextMapButton).toHaveCount(0);
		for (let i = 0; i < 3; i++) await locators.previousMapButton.click();
		await expect(locators.stageBanner).toHaveCount(0);
		await expect(locators.previewedMode).toHaveCount(0);

		// being played: the current map, the next ones a step away
		await match.goto({ tournamentId: tournament.id, matchId: semifinal.id });
		await expect(match.bannerMap("SZ", 1)).toBeVisible();
		await expect(locators.mapPreviewLabel).toHaveCount(0);
		await expect(locators.previousMapButton).toHaveCount(0);
		await locators.nextMapButton.click();
		await expect(match.bannerMap("SZ", 2)).toBeVisible();
		await expect(locators.mapPreviewLabel).toHaveText("Game 2 · upcoming");
		await locators.previousMapButton.click();
		await expect(match.bannerMap("SZ", 1)).toBeVisible();
		await expect(locators.mapPreviewLabel).toHaveCount(0);
	});
});

test.describe("LAN tournament station display screen", () => {
	test("shows a logged out viewer the stations' matches, updating live when they move", async ({
		page,
		secondUser,
		factories,
	}) => {
		const {
			tournament,
			stations: [station1, station2],
			matches: [first, second, final],
		} = await createLanTournament(factories, {
			stations: [{ locationNote: "North corner", autoAssign: false }, {}],
		});
		for (const match of [first, final]) {
			await factories.TournamentMatchStationFactory.create({
				matchId: match.id,
				stationId: station1.id,
			});
		}

		const display = new TournamentStationsDisplayPage(page);
		await display.goto(tournament.id);

		await expect(display.station(station1.id)).toContainText("North corner");
		await expect(display.now(station1.id)).toContainText("Team 1");
		await expect(display.now(station1.id)).toContainText("Team 4");
		// the final's teams aren't known yet
		await expect(display.next(station1.id)).toContainText("Winner of");
		await expect(display.next(station1.id)).toContainText("Starts in ~");
		await expect(display.locators.lastUpdated).toContainText("Last updated");
		await expect(display.now(station2.id)).toContainText("Free");
		await expect(display.locators.waiting).toContainText("Team 2");

		const organizer = await secondUser(NZAP_TEST_ID);
		const board = new TournamentAdminBoardPage(organizer.page);
		await board.goto(tournament.id);
		await board.moveMatch(second.id, station2.id);

		await expect(display.now(station2.id)).toContainText("Team 2");
		await expect(display.locators.waiting).toHaveCount(0);
	});

	test("shows a logged out viewer as many waiting matches as fit the screen, counting the rest", async ({
		page,
		factories,
	}) => {
		const {
			tournament,
			stations: [station],
			matches: [first],
		} = await createLanTournament(factories, {
			teamCount: 32,
			stations: [{ autoAssign: false }],
		});
		await factories.TournamentMatchStationFactory.create({
			matchId: first.id,
			stationId: station.id,
		});

		await page.setViewportSize({ width: 1280, height: 720 });
		const display = new TournamentStationsDisplayPage(page);
		await display.goto(tournament.id);

		// 16 first round matches, one of them on the station: the 15 waiting do not all fit
		await expect(display.locators.waitingMore).toBeVisible();
		await expect
			.poll(async () => {
				const { shown, hidden } = await display.waitingCounts();
				return {
					waiting: shown + hidden,
					someShown: shown > 0,
					restCounted: hidden > 1,
				};
			})
			.toEqual({ waiting: 15, someShown: true, restCounted: true });
	});

	test("tells a logged out viewer a tournament without stations has none", async ({
		page,
		factories,
	}) => {
		const { tournament } = await createLanTournament(factories);

		const display = new TournamentStationsDisplayPage(page);
		await display.goto(tournament.id);

		await expect(display.locators.noStationsNotice).toBeVisible();
		await expect(display.locators.waiting).toHaveCount(0);
	});
});
