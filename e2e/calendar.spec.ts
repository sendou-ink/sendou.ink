import {
	addDays,
	addHours,
	format,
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
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentInfoPage } from "./pages/tournament/tournament-info-page";
import { TournamentRegisterPage } from "./pages/tournament/tournament-register-page";
import { TournamentRulesPage } from "./pages/tournament/tournament-rules-page";

const SENDOU_INK_TOURNAMENTS_COUNT = 3;
const EXTERNAL_EVENTS_COUNT = 2;
const AM_PM = /AM|PM|a\.m\.|p\.m\./i;
const VENUE_TIMEZONE = "America/Chicago";

test.describe("Calendar", () => {
	test("applies filters and operates hidden events toggle", async ({
		page,
		factories,
	}) => {
		// all of them at the same time so they share one clock header and its toggle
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

		await calendar.reload();

		// remembers selection via search params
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

	test("sets default filters", async ({ page, factories }) => {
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

	test("moves to the previous week and back with the navigation buttons", async ({
		page,
	}) => {
		const calendar = new CalendarPage(page);
		await calendar.goto();
		await expect(calendar.locators.todayHeader).toBeVisible();

		await calendar.navigatePrevious();

		await isNotVisible(calendar.locators.todayHeader);

		await calendar.navigateNext();

		await expect(calendar.locators.todayHeader).toBeVisible();
	});

	test("renders clock header times in the browser locale", async ({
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

	test("creates, edits and deletes a calendar event", async ({ page }) => {
		await impersonate(page);

		const newEvent = new CalendarNewEventPage(page);
		await newEvent.goto();

		await newEvent.form.fill("name", "Test Calendar Event");
		await newEvent.setFirstDate(upcomingDate({ inDays: 30, hour: 17 }));
		await newEvent.form.fill("bracketUrl", "https://sendou.ink/test-bracket");

		await newEvent.form.submit();

		await expect(page).toHaveURL(/\/calendar\/\d+/);
		const eventId = Number(page.url().match(/\/calendar\/(\d+)/)?.[1]);

		const calendarEvent = new CalendarEventPage(page);
		const editedDate = upcomingDate({ inDays: 35, hour: 18 });

		const editEvent = await calendarEvent.openEdit();
		await editEvent.form.fill("name", "Renamed Calendar Event");
		await editEvent.setFirstDate(editedDate);
		await editEvent.save();

		await expect(page).toHaveURL(calendarEventPage(eventId));
		await expect(calendarEvent.startTime(editedDate)).toBeVisible();

		const calendar = new CalendarPage(page);
		const editedDateWeek = localDateToDayMonthYear(editedDate);
		await calendar.goto(editedDateWeek);

		await expect(
			calendar.tournamentCard("Renamed Calendar Event"),
		).toBeVisible();

		await calendarEvent.goto(eventId);
		await calendarEvent.delete();

		await expect(page).toHaveURL(/\/calendar$/);

		await calendar.goto(editedDateWeek);

		await expect(calendar.locators.navigateButtons.first()).toBeVisible();
		await isNotVisible(calendar.tournamentCard("Renamed Calendar Event"));
	});

	test("creates a new tournament with a map pool and follow-up bracket", async ({
		page,
		factories,
	}) => {
		// tournaments can only be added by an organizer, unlike calendar events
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

		// "Organizer picked" allows an arbitrary map pool, unlike the validated team pick pools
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

	test("browser back returns to the previous step of the tournament form", async ({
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

	test("creates a team picked tournament with a custom map pool", async ({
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

		// every mode needs one stage more than the teams pick in it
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

	test("copies a tournament keeping its follow-up bracket the same time after the start", async ({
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

	test("copies a tournament keeping registration open until the same time before the new start", async ({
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

	test("reports winners of a past event", async ({ page, factories }) => {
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

		// a team without any players can't be reported
		await reportWinners.locators.submitButton.click();
		await expect(reportWinners.locators.emptyTeamError).toBeVisible();

		await reportWinners.selectPlayer(1, "N-ZAP");
		await reportWinners.fillPlayerAsText(2, "Player Without Account");

		await reportWinners.submit();

		await expect(page).toHaveURL(calendarEventPage(event.id));

		const calendarEvent = new CalendarEventPage(page);
		await expect(calendarEvent.resultRow("Team Olive")).toContainText(
			"Player Without Account",
		);

		// reported results are loaded back into the form for editing
		await reportWinners.goto(event.id);

		await expect(reportWinners.locators.participantCountInput).toHaveValue(
			"50",
		);
		await expect(reportWinners.locators.teamNameInput).toHaveValue(
			"Team Olive",
		);
		await expect(reportWinners.locators.placingInput).toHaveValue("1");
		await expect(reportWinners.player(1)).toContainText("N-ZAP");
		await expect(reportWinners.player(2)).toHaveValue("Player Without Account");
	});
});

test.describe("LAN map", () => {
	test.describe("LAN calendar event", () => {
		// the venue is in Austin, so the form tells a viewer elsewhere its times are in the venue's zone
		test.use({ timezoneId: "Europe/Helsinki" });

		test("creates a LAN calendar event, its date entered and shown in venue time and the event on the LAN map", async ({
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

/** A time of day some days from now: far enough ahead to stay upcoming, and never a fixed date that turns into the past. */
function upcomingDate({ inDays, hour }: { inDays: number; hour: number }) {
	return set(addDays(new Date(), inDays), {
		hours: hour,
		minutes: 0,
		seconds: 0,
		milliseconds: 0,
	});
}
