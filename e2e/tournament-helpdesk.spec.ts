import { subHours } from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createInProgressMatch,
	createTeams,
	upcomingTournamentTimes,
} from "./helpers/tournament";
import { HelpdeskInboxPage } from "./pages/helpdesk/helpdesk-inbox-page";
import { HelpdeskPostPage } from "./pages/helpdesk/helpdesk-post-page";
import { NewHelpdeskPostPage } from "./pages/helpdesk/new-helpdesk-post-page";
import { ChatSidebar } from "./pages/layout/chat-sidebar";
import { TournamentMatchPage } from "./pages/tournament/tournament-match-page";
import { TournamentRegisterPage } from "./pages/tournament/tournament-register-page";
import { TournamentTeamsPage } from "./pages/tournament/tournament-teams-page";

/**
 * With the helpdesk on, a tournament's players ask its organizers for help on `/to/:id/helpdesk` and
 * request a TO from a match page. Roster requests come with a one-click action that changes the roster
 * and resolves the post in one press; a TO request is taken by an organizer with "I'm on it", both
 * written in the match chat.
 */
test.describe("Tournament helpdesk", () => {
	test("an organizer adds the player a team asked for with one click", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			name: "Squid Sprint",
			startTimes: upcomingTournamentTimes(),
			// closed already, so the team can't add players without an organizer
			regClosesAt: dateToDatabaseTimestamp(subHours(new Date(), 1)),
			helpdesk: { enabled: true, readBeforeAsking: null },
		});
		await createTeams(factories, tournament.id, [
			{ name: "Velvet Current", members: [NZAP_TEST_ID] },
		]);
		await factories.UserFactory.create({ defaultName: "Mika" });

		await impersonate(page, NZAP_TEST_ID);
		const newPost = new NewHelpdeskPostPage(page);
		await newPost.gotoTournament(tournament.id);
		await newPost.pickCategory("Add a player");
		await newPost.addPlayerForm.selectUser("player", "Mika");
		await newPost.addPlayerForm.fill("message", "Our 4th is stuck in traffic");
		await newPost.send();

		const postPage = new HelpdeskPostPage(page);
		await expect(postPage.detail.locators.status).toHaveText(
			"Waiting for an organizer",
		);

		// the tournament's author, and so its organizer
		await impersonate(page);
		const inbox = new HelpdeskInboxPage(page);
		await inbox.gotoTournament(tournament.id);
		await inbox.openPost("N-ZAP");
		await expect(inbox.detail.locators.oneClickChecks).toContainText(
			"Roster goes from 4 to 5 players",
		);
		await inbox.detail.runOneClick();
		await expect(inbox.locators.emptyOpenText).toBeVisible();

		const teamsPage = new TournamentTeamsPage(page);
		await teamsPage.goto(tournament.id);
		await expect(teamsPage.teamNamed("Velvet Current")).toBeVisible();
		await expect(teamsPage.memberNamed("Mika")).toBeVisible();
	});

	test("a team member who can add players without an organizer is led to the invite link", async ({
		page,
		factories,
	}) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			name: "Squid Sprint",
			startTimes: upcomingTournamentTimes(),
			helpdesk: { enabled: true, readBeforeAsking: null },
		});
		const [captain, teammate, friend] =
			await factories.UserFactory.createMany(3);
		await factories.FriendshipFactory.create({
			userOneId: teammate.id,
			userTwoId: friend.id,
		});
		await createTeams(factories, tournament.id, [
			{ members: [captain.id, teammate.id] },
		]);

		await impersonate(page, teammate.id);
		const newPost = new NewHelpdeskPostPage(page);
		await newPost.gotoTournament(tournament.id);
		await newPost.openCategory("Add a player");

		const register = new TournamentRegisterPage(page);
		await expect(register.locators.copyInviteLinkButton).toBeVisible();
		// adding a friend directly stays the captain's
		await isNotVisible(register.locators.addPlayerButton);
	});

	test("a player requests a TO from the match page and the organizer takes it", async ({
		page,
		factories,
	}) => {
		const { tournament, matchId } = await createInProgressMatch(factories, {
			name: "Squid Sprint",
			friendId: NZAP_TEST_ID,
			helpdesk: true,
		});

		await impersonate(page, NZAP_TEST_ID);
		const matchPage = new TournamentMatchPage(page);
		await matchPage.goto({ tournamentId: tournament.id, matchId });
		await matchPage.openTab("action");
		await expect(matchPage.locators.requestToButton).toHaveText("Request TO");
		await matchPage.requestTo();

		await expect(matchPage.locators.requestToButton).toHaveText("TO requested");
		await expect(matchPage.locators.requestToButton).toBeDisabled();

		// the tournament's author, and so its organizer
		await impersonate(page);
		await matchPage.goto({ tournamentId: tournament.id, matchId });
		await expect(matchPage.nav.locators.helpdeskWaitingIndicator).toBeVisible();
		await matchPage.openTab("admin");
		await expect(matchPage.locators.toRequest).toContainText("requested a TO");
		await matchPage.takeToRequest();
		await expect(matchPage.tab("admin")).toBeVisible();
		await expect(matchPage.locators.toRequest).toHaveCount(0);
		await expect(matchPage.nav.locators.helpdeskWaitingIndicator).toHaveCount(
			0,
		);

		const chat = new ChatSidebar(page).chat();
		await expect(chat.message("N-ZAP requested a TO")).toBeVisible();
		await expect(
			chat.message("Sendou (organizer) responded to the TO request"),
		).toBeVisible();
	});
});
