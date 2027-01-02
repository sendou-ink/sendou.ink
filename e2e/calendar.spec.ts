import { TZDate } from "@date-fns/tz";
import {
	addDays,
	addHours,
	format,
	nextWednesday,
	set,
	startOfHour,
	subDays,
	subHours,
} from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import * as Availability from "~/features/availability/core/Availability";
import {
	dateToDatabaseTimestamp,
	localDateToDayMonthYear,
} from "~/utils/dates";
import { calendarEventPage } from "~/utils/urls";
import type { Factories } from "./helpers/factories";
import { TEST_IMAGE_PATH } from "./helpers/fixtures";
import {
	datetimeLocalValue,
	expect,
	expectUploadedImage,
	impersonate,
	isNotVisible,
	test,
} from "./helpers/playwright";
import { CalendarEventPage } from "./pages/calendar/calendar-event-page";
import { CalendarNewEventPage } from "./pages/calendar/calendar-new-event-page";
import { CalendarPage } from "./pages/calendar/calendar-page";
import { LanMapPage } from "./pages/calendar/lan-map-page";
import { ReportWinnersPage } from "./pages/calendar/report-winners-page";
import { ErrorPage } from "./pages/layout/error-page";
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentInfoPage } from "./pages/tournament/tournament-info-page";
import { TournamentRegisterPage } from "./pages/tournament/tournament-register-page";
import { TournamentRulesPage } from "./pages/tournament/tournament-rules-page";

const SENDOU_INK_TOURNAMENTS_COUNT = 3;
const EXTERNAL_EVENTS_COUNT = 2;
const EVENT_NAME = "In The Zone";
const AM_PM = /AM|PM|a\.m\.|p\.m\./i;
const VENUE_TIMEZONE = "America/Chicago";

/**
 * The calendar shows a week at a time, Monday to Sunday, each event under the time it starts at, written the
 * way the viewer's locale writes times. An event of several days is listed on each of them.
 */
test.describe("Browsing the calendar", () => {
	test("moves a week back and forward", async ({ page }) => {
		const calendar = new CalendarPage(page);
		await calendar.goto();
		await expect(calendar.locators.todayHeader).toBeVisible();

		await calendar.navigatePrevious();

		await isNotVisible(calendar.locators.todayHeader);

		await calendar.navigateNext();

		await expect(calendar.locators.todayHeader).toBeVisible();
	});

	test("lists an event of several days on each of its days", async ({
		page,
		factories,
	}) => {
		// a Wednesday and the Thursday after it, so both days are in the same week
		const firstDay = set(nextWednesday(addDays(new Date(), 28)), {
			hours: 12,
			minutes: 0,
			seconds: 0,
			milliseconds: 0,
		});
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: EVENT_NAME,
			startTimes: [
				dateToDatabaseTimestamp(firstDay),
				dateToDatabaseTimestamp(addDays(firstDay, 1)),
			],
		});

		const calendar = new CalendarPage(page);
		await calendar.goto(localDateToDayMonthYear(firstDay));

		await expect(calendar.tournamentCard(EVENT_NAME)).toHaveCount(2);
	});

	test("writes the start times the way the browser's locale does", async ({
		openContext,
		factories,
	}) => {
		const now = new Date();
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes: [dateToDatabaseTimestamp(now)],
		});

		const clockHeaderTimeIn = async (locale: string) => {
			const context = await openContext({ locale });
			const calendar = new CalendarPage(await context.newPage());
			await calendar.goto(localDateToDayMonthYear(now));

			return calendar.locators.clockHeaderTimes.first();
		};

		await expect(await clockHeaderTimeIn("en-CA")).toHaveText(AM_PM);

		const gbTime = await clockHeaderTimeIn("en-GB");
		await expect(gbTime).toHaveText(/\d{1,2}:\d{2}/);
		await expect(gbTime).not.toHaveText(AM_PM);
	});

	test("lists an event under the viewer's day on a device's first visit", async ({
		openContext,
		factories,
	}) => {
		// Wednesday where the server is, still Tuesday for the viewer
		const startsAt = set(nextWednesday(new TZDate(Date.now(), "UTC")), {
			hours: 2,
			minutes: 0,
			seconds: 0,
			milliseconds: 0,
		});
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: EVENT_NAME,
			startTimes: [dateToDatabaseTimestamp(startsAt)],
		});

		const context = await openContext({
			locale: "en-US",
			timezoneId: "America/New_York",
		});
		// the server doesn't know the viewer's timezone yet
		await context.clearCookies({ name: "timezone" });
		const calendar = new CalendarPage(await context.newPage());
		await calendar.goto(localDateToDayMonthYear(startsAt));

		await expect(
			calendar.tournamentCardOn("Tuesday", EVENT_NAME),
		).toBeVisible();
		await expect(calendar.tournamentCard(EVENT_NAME)).toHaveCount(1);
	});
});

/**
 * Filtering needs logging in. Filters hide events instead of dropping them: a start time with hidden events gets
 * a toggle showing them. The filters are kept in the URL, and can be saved as the user's default, which then
 * applies whenever the calendar is opened without filters of its own. The iCal feed link carries the filters too.
 */
test.describe("Filters", () => {
	test("asks a logged out user to log in to filter", async ({ page }) => {
		const calendar = new CalendarPage(page);
		await calendar.goto();

		await calendar.locators.addFilterButton.click();

		await expect(calendar.locators.logInToFilterPrompt).toBeVisible();
	});

	test("hides the events a filter leaves out behind a toggle", async ({
		page,
		factories,
	}) => {
		const now = await sendouInkAndExternalEventsStartingAt(factories);
		await impersonate(page, NZAP_TEST_ID);
		const calendar = new CalendarPage(page);
		await calendar.goto(localDateToDayMonthYear(now));
		await expect(calendar.locators.tournamentCards).toHaveCount(
			SENDOU_INK_TOURNAMENTS_COUNT + EXTERNAL_EVENTS_COUNT,
		);

		await calendar.addEventTypeFilter("isSendou");

		await expect(calendar.locators.tournamentCards).toHaveCount(
			SENDOU_INK_TOURNAMENTS_COUNT,
		);

		await calendar.toggleHiddenEvents();

		await expect(calendar.locators.tournamentCards).toHaveCount(
			SENDOU_INK_TOURNAMENTS_COUNT + EXTERNAL_EVENTS_COUNT,
		);

		await calendar.toggleHiddenEvents();

		await expect(calendar.locators.tournamentCards).toHaveCount(
			SENDOU_INK_TOURNAMENTS_COUNT,
		);
	});

	test("keeps the filters over a reload", async ({ page, factories }) => {
		const now = await sendouInkAndExternalEventsStartingAt(factories);
		await impersonate(page, NZAP_TEST_ID);
		const calendar = new CalendarPage(page);
		await calendar.goto(localDateToDayMonthYear(now));
		await calendar.addEventTypeFilter("isSendou");
		await expect(calendar.locators.tournamentCards).toHaveCount(
			SENDOU_INK_TOURNAMENTS_COUNT,
		);

		await calendar.reload();

		await expect(calendar.locators.tournamentCards).toHaveCount(
			SENDOU_INK_TOURNAMENTS_COUNT,
		);
	});

	test("applies the saved default filters until they are changed", async ({
		page,
		factories,
	}) => {
		// not hosted on sendou.ink, so the ranked filter hides it
		const now = new Date();
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes: [dateToDatabaseTimestamp(now)],
		});

		await impersonate(page, NZAP_TEST_ID);

		const calendar = new CalendarPage(page);
		await calendar.goto(localDateToDayMonthYear(now));

		await expect(calendar.locators.tournamentCards).toHaveCount(1);
		await isNotVisible(calendar.locators.hiddenEventsButtons);

		await calendar.addEventTypeFilter("isRanked");
		await expect(calendar.locators.eventTypeFilterPill).toBeVisible();
		await calendar.saveFiltersAsDefault();

		await expect(calendar.locators.hiddenEventsButtons).toHaveCount(1);
		await expect(calendar.locators.tournamentCards).toHaveCount(0);

		await calendar.goto(localDateToDayMonthYear(now));

		// remembers selection via user preferences
		await expect(calendar.locators.hiddenEventsButtons).toHaveCount(1);

		await calendar.removeEventTypeFilter();

		// removing the filter sticks instead of falling back to the saved default
		await expect(calendar.locators.tournamentCards).toHaveCount(1);
		await isNotVisible(calendar.locators.hiddenEventsButtons);

		await calendar.reload();

		await expect(calendar.locators.tournamentCards).toHaveCount(1);
		await isNotVisible(calendar.locators.hiddenEventsButtons);
	});

	test("the iCal feed has only the events the filters show", async ({
		page,
		factories,
	}) => {
		const now = new Date();
		await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			name: "Hosted Here",
			startTimes: [dateToDatabaseTimestamp(now)],
		});
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: "Hosted Elsewhere",
			startTimes: [dateToDatabaseTimestamp(now)],
		});
		await impersonate(page, NZAP_TEST_ID);
		const calendar = new CalendarPage(page);
		await calendar.goto(localDateToDayMonthYear(now));

		await calendar.addEventTypeFilter("isSendou");
		await expect(calendar.locators.hiddenEventsButtons.first()).toBeVisible();
		const feed = await calendar.fetchICalFeed(await calendar.icalFeedUrl());

		expect(feed.body).toContain("Hosted Here");
		expect(feed.body).not.toContain("Hosted Elsewhere");
	});
});

/**
 * Any user whose Discord account is at least three months old can add an event hosted elsewhere to the calendar,
 * linking to its bracket. Only its author can edit it, and delete it only before it starts.
 */
test.describe("Calendar events", () => {
	test("adds an event, which is then on the calendar on its day", async ({
		page,
	}) => {
		await impersonate(page);

		const newEvent = new CalendarNewEventPage(page);
		await newEvent.goto();

		await newEvent.form.fill("name", EVENT_NAME);
		const startTime = upcomingDate({ inDays: 30, hour: 17 });
		await newEvent.setFirstDate(startTime);
		await newEvent.form.fill("bracketUrl", "https://sendou.ink/test-bracket");
		await newEvent.form.submit();

		await expect(page).toHaveURL(/\/calendar\/\d+/);

		const calendar = new CalendarPage(page);
		await calendar.goto(localDateToDayMonthYear(startTime));

		await expect(calendar.tournamentCard(EVENT_NAME)).toBeVisible();
	});

	test("adds an event with a logo, which is kept when the event is edited", async ({
		page,
		factories,
	}) => {
		// a supporter, so the logo doesn't wait for a moderator
		const supporter = await factories.UserFactory.create(null, {
			patronTier: 2,
		});
		await impersonate(page, supporter.id);

		const newEvent = new CalendarNewEventPage(page);
		await newEvent.goto();
		await newEvent.form.fill("name", EVENT_NAME);
		const startTime = upcomingDate({ inDays: 30, hour: 17 });
		await newEvent.setFirstDate(startTime);
		await newEvent.form.fill("bracketUrl", "https://sendou.ink/test-bracket");
		await newEvent.form.setImage("avatarImgId", TEST_IMAGE_PATH);
		await newEvent.form.submit();

		const calendarEvent = new CalendarEventPage(page);
		await expect(page).toHaveURL(/\/calendar\/\d+/);
		await expectUploadedImage(calendarEvent.locators.logo, "full");

		const editEvent = await calendarEvent.openEdit();
		await editEvent.form.fill("name", "Renamed Calendar Event");
		await editEvent.save();

		await expect(calendarEvent.heading("Renamed Calendar Event")).toBeVisible();
		await expectUploadedImage(calendarEvent.locators.logo, "full");
	});

	test("a user whose Discord account is newer than three months can't add events", async ({
		page,
		factories,
	}) => {
		const newcomer = await factories.UserFactory.create({
			discordId: factories.UserFactory.discordIdCreatedAt(
				subDays(new Date(), 30),
			),
		});
		await impersonate(page, newcomer.id);

		const errorPage = new ErrorPage(page);
		await new CalendarNewEventPage(page).goto();

		await expect(errorPage.heading("Error 403 Forbidden")).toBeVisible();
	});

	test("the author renames the event and moves it to another day", async ({
		page,
		factories,
	}) => {
		const event = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: EVENT_NAME,
			startTimes: [
				dateToDatabaseTimestamp(upcomingDate({ inDays: 30, hour: 17 })),
			],
		});
		const movedTo = upcomingDate({ inDays: 35, hour: 18 });
		await impersonate(page);
		const calendarEvent = new CalendarEventPage(page);
		await calendarEvent.goto(event.id);

		const editEvent = await calendarEvent.openEdit();
		await editEvent.form.fill("name", "Renamed Calendar Event");
		await editEvent.setFirstDate(movedTo);
		await editEvent.save();

		await expect(page).toHaveURL(calendarEventPage(event.id));
		await expect(calendarEvent.startTime(movedTo)).toBeVisible();

		const calendar = new CalendarPage(page);
		await calendar.goto(localDateToDayMonthYear(movedTo));

		await expect(
			calendar.tournamentCard("Renamed Calendar Event"),
		).toBeVisible();
	});

	test("the author deletes an upcoming event, removing it from the calendar", async ({
		page,
		factories,
	}) => {
		const startTime = upcomingDate({ inDays: 30, hour: 17 });
		const event = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: EVENT_NAME,
			startTimes: [dateToDatabaseTimestamp(startTime)],
		});
		await impersonate(page);
		const calendarEvent = new CalendarEventPage(page);
		await calendarEvent.goto(event.id);

		await calendarEvent.delete();

		await expect(page).toHaveURL(/\/calendar$/);

		const calendar = new CalendarPage(page);
		await calendar.goto(localDateToDayMonthYear(startTime));

		await expect(calendar.locators.navigateButtons.first()).toBeVisible();
		await isNotVisible(calendar.tournamentCard(EVENT_NAME));
	});

	test("an event that has started can be edited but not deleted", async ({
		page,
		factories,
	}) => {
		const event = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes: [dateToDatabaseTimestamp(subDays(new Date(), 1))],
		});
		await impersonate(page);

		const calendarEvent = new CalendarEventPage(page);
		await calendarEvent.goto(event.id);

		await expect(calendarEvent.locators.editButton).toBeVisible();
		await isNotVisible(calendarEvent.locators.deleteButton);
	});

	test("another user can neither edit nor delete the event", async ({
		page,
		factories,
	}) => {
		const event = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 1))],
		});
		await impersonate(page, NZAP_TEST_ID);

		const calendarEvent = new CalendarEventPage(page);
		await calendarEvent.goto(event.id);

		await isNotVisible(calendarEvent.locators.editButton);
		await isNotVisible(calendarEvent.locators.deleteButton);
	});
});

/**
 * Once an event has started its author can report the teams that placed in it, with how many took part. Each
 * team needs a player, either a sendou.ink user or a name typed in for a player without an account. The results
 * are shown on the event's page.
 */
test.describe("Reporting winners", () => {
	test("reported results show on the event's page and load back into the form", async ({
		page,
		factories,
	}) => {
		const event = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes: [dateToDatabaseTimestamp(subDays(new Date(), 1))],
		});
		const reportWinners = new ReportWinnersPage(page);
		const calendarEvent = new CalendarEventPage(page);

		await test.step("Sendou reports the winning team", async () => {
			await impersonate(page);
			await calendarEvent.goto(event.id);
			await calendarEvent.locators.reportWinnersButton.click();

			await reportWinners.locators.participantCountInput.fill("50");
			await reportWinners.locators.teamNameInput.fill("Team Olive");
			await reportWinners.locators.placingInput.fill("1");
			await reportWinners.selectPlayer(1, "N-ZAP");
			await reportWinners.fillPlayerAsText(2, "Player Without Account");
			await reportWinners.submit();

			await expect(page).toHaveURL(calendarEventPage(event.id));
			await expect(calendarEvent.resultRow("Team Olive")).toContainText(
				"Player Without Account",
			);
		});

		await test.step("Opening the form again shows what was reported", async () => {
			await reportWinners.goto(event.id);

			await expect(reportWinners.locators.participantCountInput).toHaveValue(
				"50",
			);
			await expect(reportWinners.locators.teamNameInput).toHaveValue(
				"Team Olive",
			);
			await expect(reportWinners.locators.placingInput).toHaveValue("1");
			await expect(reportWinners.player(1)).toContainText("N-ZAP");
			await expect(reportWinners.player(2)).toHaveValue(
				"Player Without Account",
			);
		});
	});

	test("a team without any players can't be reported", async ({
		page,
		factories,
	}) => {
		const event = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes: [dateToDatabaseTimestamp(subDays(new Date(), 1))],
		});
		await impersonate(page);
		const reportWinners = new ReportWinnersPage(page);
		await reportWinners.goto(event.id);

		await reportWinners.locators.participantCountInput.fill("50");
		await reportWinners.locators.teamNameInput.fill("Team Olive");
		await reportWinners.locators.placingInput.fill("1");
		await reportWinners.locators.submitButton.click();

		await expect(reportWinners.locators.emptyTeamError).toBeVisible();
	});

	test("winners can't be reported before the event starts", async ({
		page,
		factories,
	}) => {
		const event = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 1))],
		});
		await impersonate(page);

		const calendarEvent = new CalendarEventPage(page);
		await calendarEvent.goto(event.id);

		await expect(calendarEvent.locators.editButton).toBeVisible();
		await isNotVisible(calendarEvent.locators.reportWinnersButton);
	});
});

/**
 * Tournament organizers add tournaments hosted on sendou.ink with the same form, in steps (basics, teams, maps,
 * format and prizes) the browser's back button moves between. The maps are either picked by the organizer, any
 * map pool going, or by the teams from a pool with at least one stage more per mode than each team picks.
 * The format is built from brackets, follow-ups getting the teams of the brackets before them.
 */
test.describe("Adding tournaments", () => {
	test("adds a tournament with a logo, an organizer picked map pool and a follow-up bracket", async ({
		page,
		factories,
	}) => {
		const organizer = await factories.UserFactory.create(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});

		await impersonate(page, organizer.id);

		const newTournament = new CalendarNewEventPage(page);
		await newTournament.gotoNewTournament();

		const startTime = upcomingDate({ inDays: 30, hour: 17 });
		const mapPool = [
			{ stage: "Scorch Gorge", mode: "Splat Zones" },
			{ stage: "Eeltail Alley", mode: "Tower Control" },
			{ stage: "Hagglefish Market", mode: "Rainmaker" },
		];

		await newTournament.form.fill("name", "Test Tournament");
		await newTournament.form.fill(
			"description",
			"An automated test tournament",
		);
		await newTournament.setFirstDate(startTime);
		await newTournament.form.setImage("avatarImgId", TEST_IMAGE_PATH);
		await newTournament.form.fill("discordInviteCode", "test-invite");

		// flip a tournament setting away from its default
		await newTournament.goToStep("teams");
		await newTournament.form.check("requireInGameNames");

		await newTournament.goToStep("maps");
		await newTournament.form.checkItems("mapPickingStyle", ["TO"]);
		await newTournament.pickMapPool(mapPool);

		await newTournament.addFollowUpBracket({
			name: "Underground bracket",
			format: "Single elimination",
			placements: [-1],
		});

		await newTournament.save();

		await expect(page).toHaveURL(/\/to\/\d+/);
		const tournamentId = Number(page.url().match(/\/to\/(\d+)/)?.[1]);

		const tournamentInfo = new TournamentInfoPage(page);
		await tournamentInfo.goto(tournamentId);
		await expect(tournamentInfo.startTime(startTime).first()).toBeVisible();

		// the uploaded logo is stored with a downscaled copy for small spots
		await expectUploadedImage(tournamentInfo.locators.headerLogo, "full");
		await expectUploadedImage(tournamentInfo.nav.locators.logo, "small");

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournamentId);
		await expect(brackets.bracketTab("Underground")).toBeVisible();

		// the TO map pool round-trips onto the rules page
		const rules = new TournamentRulesPage(page);
		await rules.goto(tournamentId);
		for (const { stage, mode } of mapPool) {
			await expect(rules.stageName(stage)).toBeVisible();
			await expect(rules.modeImage(mode).first()).toBeVisible();
		}

		// the rest of what was filled in is there when the tournament is edited
		const admin = new TournamentAdminPage(page);
		await admin.goto(tournamentId);
		const editTournament = await admin.editEventInfo();
		await expect(editTournament.locators.descriptionInput).toHaveValue(
			"An automated test tournament",
		);
		await expect(editTournament.locators.discordInviteCodeInput).toHaveValue(
			"test-invite",
		);
		await editTournament.goToStep("teams");
		await expect(
			editTournament.locators.requireInGameNamesSwitch,
		).toBeChecked();
	});

	test("adds a team picked tournament with a custom map pool", async ({
		page,
		factories,
	}) => {
		const organizer = await factories.UserFactory.create(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});

		await impersonate(page, organizer.id);

		const newTournament = new CalendarNewEventPage(page);
		await newTournament.gotoNewTournament();

		await newTournament.form.fill("name", "Team Pick Tournament");
		await newTournament.setFirstDate(upcomingDate({ inDays: 30, hour: 17 }));

		await newTournament.goToStep("maps");
		await newTournament.form.checkItems("mapPickingStyle", ["AUTO"]);
		await newTournament.setTeamPickModes(["Splat Zones", "Tower Control"]);
		await newTournament.teamPickCountInput("Splat Zones").fill("2");
		await newTournament.teamPickCountInput("Tower Control").fill("2");
		await newTournament.form.checkItems("teamPickPool", ["CUSTOM"]);

		const stages = ["Scorch Gorge", "Eeltail Alley", "Hagglefish Market"];
		const customPool = stages.flatMap((stage) => [
			{ stage, mode: "Splat Zones" },
			{ stage, mode: "Tower Control" },
		]);

		await newTournament.pickMapPool(
			customPool.filter((map) => map.stage !== "Hagglefish Market"),
		);
		await expect(
			newTournament.teamPickPoolStatus("SZ needs at least 3 stages (has 2)"),
		).toBeVisible();

		await newTournament.pickMapPool(
			customPool.filter((map) => map.stage === "Hagglefish Market"),
		);
		await expect(
			newTournament.teamPickPoolStatus(
				"The map pool has enough stages in every mode",
			),
		).toBeVisible();

		await newTournament.save();

		await expect(page).toHaveURL(/\/to\/\d+/);
		const tournamentId = Number(page.url().match(/\/to\/(\d+)/)?.[1]);

		// the picked modes, counts and custom pool round-trip onto the rules page
		const rules = new TournamentRulesPage(page);
		await rules.goto(tournamentId);
		await expect(rules.rule("each team picking 2× SZ, 2× TC")).toBeVisible();
		await expect(
			rules.rule("Maps are limited to the map pool above"),
		).toBeVisible();
		for (const stage of stages) {
			await expect(rules.stageName(stage)).toBeVisible();
		}
	});

	test("browser back returns to the previous step of the form", async ({
		page,
		factories,
	}) => {
		const organizer = await factories.UserFactory.create(null, {
			roles: ["TOURNAMENT_ORGANIZER"],
		});

		await impersonate(page, organizer.id);

		const newTournament = new CalendarNewEventPage(page);
		await newTournament.gotoNewTournament();

		await newTournament.form.fill("name", "Test Tournament");
		await newTournament.form.fill("discordInviteCode", "test-invite");
		await newTournament.goToStep("teams");
		await expect(newTournament.stepButton("teams")).toHaveAttribute(
			"aria-current",
			"step",
		);
		await expect(page).toHaveURL(/step=teams/);

		await page.goBack();

		await expect(newTournament.stepButton("basics")).toHaveAttribute(
			"aria-current",
			"step",
		);
		await expect(newTournament.locators.nameInput).toHaveValue(
			"Test Tournament",
		);
		await isNotVisible(newTournament.locators.discardChangesButton);
	});

	/**
	 * An organizer can fill the form in from one of their earlier tournaments. Times of the copy keep their
	 * distance to the start: a follow-up bracket starting a day after the start still does, and registration
	 * closing an hour before it still does when the copy gets a new start time.
	 */
	test.describe("Copying a tournament", () => {
		test("keeps a follow-up bracket the same time after the start", async ({
			page,
			factories,
		}) => {
			const organizer = await factories.UserFactory.create(null, {
				roles: ["TOURNAMENT_ORGANIZER"],
			});
			const copiedStartTime = startOfHour(subDays(new Date(), 7));
			const copied = await factories.TournamentFactory.create({
				authorId: organizer.id,
				startTimes: [dateToDatabaseTimestamp(copiedStartTime)],
				mapPickingStyle: "AUTO",
				bracketProgression: [
					{
						name: "Groups",
						type: "round_robin",
						requiresCheckIn: false,
						settings: { teamsPerGroup: 4 },
					},
					{
						name: "Final Stage",
						type: "single_elimination",
						requiresCheckIn: true,
						startTime: dateToDatabaseTimestamp(addHours(copiedStartTime, 24)),
						settings: {},
						sources: [{ bracketIdx: 0, placements: [1, 2] }],
					},
				],
			});

			await impersonate(page, organizer.id);

			const newTournament = new CalendarNewEventPage(page);
			await newTournament.gotoNewTournament();
			await newTournament.copyTournament(copied.eventId);

			await newTournament.form.fill("name", "Copied Tournament");
			const startTime = await newTournament.tournamentStartTime();
			const followUpStartTime = addHours(startTime, 24);

			// starting on another day than the tournament, the card shows the date too
			await newTournament.goToStep("format");
			await expect(newTournament.bracketCard("Final Stage")).toContainText(
				new Intl.DateTimeFormat("en-US", {
					month: "short",
					day: "numeric",
				}).format(followUpStartTime),
			);

			await newTournament.selectBracket(1);
			await expect(newTournament.locators.bracketStartTimeInput).toHaveValue(
				datetimeLocalValue(followUpStartTime),
			);

			await newTournament.save();

			await expect(page).toHaveURL(/\/to\/\d+/);
		});

		test("keeps registration open until the same time before the new start", async ({
			page,
			factories,
		}) => {
			const organizer = await factories.UserFactory.create(null, {
				roles: ["TOURNAMENT_ORGANIZER"],
			});
			const copiedStartTime = startOfHour(subDays(new Date(), 7));
			const copied = await factories.TournamentFactory.create({
				authorId: organizer.id,
				startTimes: [dateToDatabaseTimestamp(copiedStartTime)],
				mapPickingStyle: "AUTO",
				regClosesAt: dateToDatabaseTimestamp(subHours(copiedStartTime, 1)),
			});

			await impersonate(page, organizer.id);

			const newTournament = new CalendarNewEventPage(page);
			await newTournament.gotoNewTournament();
			await newTournament.copyTournament(copied.eventId);

			await expect(newTournament.locators.copiedNotice).toBeVisible();
			await expect(newTournament.locators.nameInput).toBeFocused();

			await newTournament.form.fill("name", "Copied Tournament");
			const startTime = await newTournament.tournamentStartTime();
			await newTournament.setFirstDate(addDays(startTime, 7));
			await newTournament.save();

			await expect(page).toHaveURL(/\/to\/\d+/);
			const tournamentId = Number(page.url().match(/\/to\/(\d+)/)?.[1]);

			const register = new TournamentRegisterPage(page);
			await register.goto(tournamentId);

			await expect(register.locators.saveTeamButton).toBeVisible();
			await isNotVisible(register.locators.registrationClosedAlert);
		});
	});
});

/**
 * An event or tournament with a venue is a LAN. The LAN map has a marker for each upcoming LAN, opening a card
 * linking to its page, and of the LANs held at the same venue only the next one is shown. A LAN's times are
 * entered and shown in the venue's timezone.
 */
test.describe("LAN map", () => {
	test.describe("LAN calendar event", () => {
		// the venue is in Austin, so the form tells a viewer elsewhere its times are in the venue's zone
		test.use({ timezoneId: "Europe/Helsinki" });

		test("adds a LAN calendar event, its date entered and shown in venue time and the event on the LAN map", async ({
			page,
			factories,
		}) => {
			const calendarEventAdder = await factories.UserFactory.create();
			await impersonate(page, calendarEventAdder.id);

			const newEvent = new CalendarNewEventPage(page);
			await newEvent.goto();

			await newEvent.form.fill("name", "Austin Calendar LAN");
			await newEvent.form.check("isLan");
			await newEvent.pickVenue("Austin Convention Center");
			await expect(newEvent.locators.venueTimeNotice).toBeVisible();

			// entered as the venue's wall clock, 10:00 in Austin
			const enteredDate = upcomingDate({ inDays: 30, hour: 10 });
			await newEvent.setFirstDate(enteredDate);
			await newEvent.form.fill("bracketUrl", "https://sendou.ink/test-bracket");
			await newEvent.form.submit();

			await expect(page).toHaveURL(/\/calendar\/\d+/);
			const eventId = Number(page.url().match(/\/calendar\/(\d+)/)?.[1]);

			const startsAt = new Date(
				Availability.localToTimestamp({
					date: format(enteredDate, "yyyy-MM-dd"),
					time: "10:00",
					timezone: VENUE_TIMEZONE,
				}) * 1000,
			);
			const calendarEvent = new CalendarEventPage(page);
			await expect(calendarEvent.startTime(startsAt).first()).toContainText(
				/10:00( AM)? local/,
			);
			await expect(calendarEvent.locators.venueInfo).toContainText(
				"Austin Convention Center",
			);

			const lanMap = new LanMapPage(page);
			await lanMap.goto();
			await lanMap.openCard("Austin Calendar LAN");
			await lanMap.cardLink("Austin Calendar LAN").click();
			await expect(page).toHaveURL(calendarEventPage(eventId));
			await expect(calendarEvent.locators.venueInfo).toBeVisible();
		});
	});

	test("shows upcoming LANs and opens their cards", async ({
		page,
		factories,
	}) => {
		const startTimes = [dateToDatabaseTimestamp(addDays(new Date(), 3))];
		const helsinki = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: "Helsinki LAN",
			startTimes,
		});
		await factories.CalendarEventVenueFactory.create({
			eventId: helsinki.id,
			name: "Messukeskus",
			address: "Messuaukio 1, 00520 Helsinki, Finland",
			city: "Helsinki",
			countryCode: "FI",
			latitude: 60.2033,
			longitude: 24.9364,
			timezone: "Europe/Helsinki",
		});
		const austin = await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: "Austin LAN",
			startTimes,
		});
		await factories.CalendarEventVenueFactory.create({
			eventId: austin.id,
			name: "Austin Convention Center",
			address: "500 East Cesar Chavez Street, 78701 Austin, TX, United States",
			city: "Austin",
			countryCode: "US",
			latitude: 30.2636,
			longitude: -97.7397,
			timezone: VENUE_TIMEZONE,
		});
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: "Online event",
			startTimes,
		});

		const calendar = new CalendarPage(page);
		await calendar.goto();
		const lanMap = await calendar.openLanMap();

		await expect(lanMap.marker("Helsinki LAN")).toBeVisible();
		await expect(lanMap.marker("Austin LAN")).toBeVisible();
		await isNotVisible(lanMap.marker("Online event"));

		await lanMap.openCard("Austin LAN");
		await expect(lanMap.locators.card).toContainText("Austin LAN");
		await expect(lanMap.locators.card).toContainText("Austin");

		await lanMap.openCard("Helsinki LAN");
		await expect(lanMap.locators.card).toContainText("Helsinki LAN");

		await lanMap.cardLink("Helsinki LAN").click();
		await expect(page).toHaveURL(calendarEventPage(helsinki.id));
		await expect(new CalendarEventPage(page).locators.venueInfo).toContainText(
			"Messukeskus",
		);
	});

	test("shows only the next LAN of a venue that hosts several", async ({
		page,
		factories,
	}) => {
		const seriesEvents = [
			{ name: "Chicago LAN #3", inDays: 60 },
			{ name: "Chicago LAN #1", inDays: 5 },
			{ name: "Chicago LAN #2", inDays: 30 },
		];
		for (const { name, inDays } of seriesEvents) {
			const event = await factories.CalendarEventFactory.create({
				authorId: ADMIN_ID,
				name,
				startTimes: [dateToDatabaseTimestamp(addDays(new Date(), inDays))],
			});
			await factories.CalendarEventVenueFactory.create({
				eventId: event.id,
				name: "McCormick Place",
				address: "2301 South King Drive, 60616 Chicago, IL, United States",
				city: "Chicago",
				countryCode: "US",
				latitude: 41.8514,
				longitude: -87.6157,
				timezone: VENUE_TIMEZONE,
			});
		}

		const lanMap = new LanMapPage(page);
		await lanMap.goto();

		await expect(lanMap.marker("Chicago LAN #1")).toBeVisible();
		await expect(lanMap.marker(/Chicago LAN/)).toHaveCount(1);
	});

	test("says there are no LANs instead of showing an empty map", async ({
		page,
	}) => {
		const lanMap = new LanMapPage(page);
		await lanMap.goto();

		await expect(lanMap.locators.noLansText).toBeVisible();
		await isNotVisible(lanMap.locators.map);
	});
});

/** Sendou.ink tournaments and events hosted elsewhere, all starting now so they share one start time and its toggle. Returns the time. */
async function sendouInkAndExternalEventsStartingAt(factories: Factories) {
	const now = new Date();
	const startTimes = [dateToDatabaseTimestamp(now)];
	for (let i = 0; i < SENDOU_INK_TOURNAMENTS_COUNT; i++) {
		await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes,
		});
	}
	for (let i = 0; i < EXTERNAL_EVENTS_COUNT; i++) {
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes,
		});
	}

	return now;
}

/** A time of day some days from now: far enough ahead to stay upcoming, and never a fixed date that turns into the past. */
function upcomingDate({ inDays, hour }: { inDays: number; hour: number }) {
	return set(addDays(new Date(), inDays), {
		hours: hour,
		minutes: 0,
		seconds: 0,
		milliseconds: 0,
	});
}
