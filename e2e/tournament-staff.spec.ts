import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createTeams,
	ROSTER_SIZE,
	startedTournamentTimes,
	teamSeeds,
	upcomingTournamentTimes,
} from "./helpers/tournament";
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentMatchPage } from "./pages/tournament/tournament-match-page";

test.describe("Tournament staff", () => {
	test("gives and takes away staff role", async ({ page, factories }) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: upcomingTournamentTimes(),
		});

		await impersonate(page, ADMIN_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		const staff = await admin.openStaff();

		// the tournament author is always shown as an organizer (info only)
		await expect(staff.locators.authorRow).toBeVisible();

		await staff.addStaffer("N-ZAP");

		await expect(staff.staffRow("N-ZAP")).toBeVisible();

		await staff.removeStaffer();

		await isNotVisible(staff.staffRow("N-ZAP"));
	});

	test("gives organizer role which allows another user to TO", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: upcomingTournamentTimes(),
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);

		// no access yet, so redirected to info
		await expect(page).toHaveURL(/\/info$/);

		await impersonate(page, ADMIN_ID);
		await admin.goto(tournament.id);
		const staff = await admin.openStaff();
		await staff.addStaffer("N-ZAP", "ORGANIZER");

		await impersonate(page, NZAP_TEST_ID);
		await admin.goto(tournament.id);

		// an organizer gets admin page access
		await expect(admin.adminTab("Teams")).toBeVisible();
		// but an organizer has no perms to manage staff
		await isNotVisible(admin.adminTab("Staff"));
	});

	test("gives staff role which allows another user to see limited info", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
		});
		await createTeams(factories, tournament.id, teamSeeds(2));
		const matches = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		const matchId = matches[0].id;

		await impersonate(page, NZAP_TEST_ID);

		const match = new TournamentMatchPage(page);
		await match.goto({ tournamentId: tournament.id, matchId });

		await isNotVisible(match.locators.roomPass);

		await impersonate(page, ADMIN_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		const staff = await admin.openStaff();
		await staff.addStaffer("N-ZAP", "STREAMER");

		await expect(staff.staffRow("N-ZAP")).toContainText("streamer");

		await impersonate(page, NZAP_TEST_ID);
		await match.goto({ tournamentId: tournament.id, matchId });

		await expect(match.locators.roomPass).toBeVisible();
	});

	test("streamer sets an active roster, reports a game and undoes it", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			startTimes: startedTournamentTimes(),
		});
		// one sub on the first team, so its active roster has to be picked before reporting
		await createTeams(factories, tournament.id, [
			{ rosterSize: ROSTER_SIZE + 1 },
			{},
		]);
		const matches = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		await factories.TournamentStaffFactory.create({
			tournamentId: tournament.id,
			userId: NZAP_TEST_ID,
			role: "STREAMER",
		});

		await impersonate(page, NZAP_TEST_ID);

		const match = new TournamentMatchPage(page);
		await match.goto({ tournamentId: tournament.id, matchId: matches[0].id });

		await match.openTab("rosters");
		await match.setActiveRoster("alpha", [0, 1, 2, 3]);

		await match.openTab("action");
		await match.reportResult({ mapsToReport: 1, setEnds: false });
		await expect(match.score([1, 0])).toBeVisible();

		await match.undoLastReport();
		await expect(match.score([0, 0])).toBeVisible();
	});
});
