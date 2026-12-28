import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { teamPage } from "~/utils/urls";
import type { Factories } from "./helpers/factories";
import {
	expect,
	expectIsHydrated,
	holdScripts,
	impersonate,
	isNotVisible,
	navigate,
	test,
} from "./helpers/playwright";
import { ROSTER_SIZE } from "./helpers/tournament";
import { FrontPage } from "./pages/front-page/front-page";
import { AnythingAdder } from "./pages/layout/anything-adder";
import { ErrorPage } from "./pages/layout/error-page";
import { JoinTeamPage } from "./pages/team/join-team-page";
import { NewTeamPage } from "./pages/team/new-team-page";
import { TeamEditPage } from "./pages/team/team-edit-page";
import { TeamPage } from "./pages/team/team-page";
import { UserPage } from "./pages/user/user-page";

const TEAM_NAME = "Alliance Rogue";
const SECONDARY_TEAM_NAME = "Team Olive";
const TOURNAMENT_NAME = "In The Zone 30";

test.describe("New team creation", () => {
	test("creates new team", async ({ page }) => {
		await impersonate(page, NZAP_TEST_ID);
		await navigate({ page, url: "/" });

		await new AnythingAdder(page).add("team");

		await expect(page).toHaveURL(/t\/new/);

		const newTeam = new NewTeamPage(page);
		await newTeam.form.fill("name", "Chimera");
		await newTeam.form.submit();

		await expect(page).toHaveURL(/chimera/);
		const team = new TeamPage(page);
		await expect(team.name("Chimera")).toBeVisible();
		await expect(team.ownerBadge(NZAP_TEST_ID)).toBeVisible();
	});

	test("submitting before the page has hydrated keeps the typed name", async ({
		page,
	}) => {
		await impersonate(page, NZAP_TEST_ID);

		const releaseScripts = await holdScripts(page);
		const newTeam = new NewTeamPage(page);
		await newTeam.gotoWithoutHydrating();
		await newTeam.nameInput.fill("Chimera");
		await newTeam.nameInput.press("Enter");

		releaseScripts();
		await expectIsHydrated(page);
		await expect(newTeam.nameInput).toHaveValue("Chimera");
		await newTeam.form.submit();

		await expect(new TeamPage(page).name("Chimera")).toBeVisible();
	});
});

test.describe("Team page", () => {
	test("invite link of a team that doesn't exist shows the 404 page to a logged out visitor", async ({
		page,
	}) => {
		const errorPage = new ErrorPage(page);
		await errorPage.goto(`${teamPage("no-such-team")}/join?code=x`);

		await expect(errorPage.locators.notFoundHeading).toBeVisible();
	});

	test("edit team info", async ({ page, factories }) => {
		const { customUrl } = await factories.TeamFactory.create({
			name: TEAM_NAME,
			memberUserIds: [ADMIN_ID],
		});

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		const teamEdit = await team.openEdit();
		await teamEdit.form.fill("name", "Better Alliance Rogue");
		await teamEdit.form.fill("bsky", "BetterAllianceRogue");
		await teamEdit.form.fill("bio", "shorter bio");
		await teamEdit.form.submit();

		await expect(page).toHaveURL(/better-alliance-rogue/);
		await expect(team.locators.bio).toHaveText("shorter bio");
		await expect(team.locators.bskyLink).toHaveAttribute(
			"href",
			"https://bsky.app/profile/BetterAllianceRogue",
		);
	});

	test("edits and removes team map preferences", async ({
		page,
		factories,
	}) => {
		const { customUrl } = await factories.TeamFactory.create({
			name: TEAM_NAME,
			memberUserIds: [ADMIN_ID],
		});

		await impersonate(page, ADMIN_ID);

		const teamEdit = new TeamEditPage(page);
		await teamEdit.goto(customUrl);

		// a team without preferences has nothing to remove
		await isNotVisible(teamEdit.locators.removeMapPreferencesButton);

		await teamEdit.maps.setModePreference("SZ", "Prefer");
		await teamEdit.maps.setModePreference("TW", "Avoid");
		await teamEdit.maps.selectModeTab("SZ");
		await teamEdit.maps.mapButton("SZ", 1).click();
		await teamEdit.saveMapPreferences();

		// reload so the form shows what was actually persisted
		await teamEdit.goto(customUrl);
		await expect(teamEdit.maps.preferenceRadio("SZ", "Prefer")).toBeChecked();
		await expect(teamEdit.maps.preferenceRadio("TW", "Avoid")).toBeChecked();
		await teamEdit.maps.selectModeTab("SZ");
		await expect(teamEdit.maps.mapButton("SZ", 1)).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		await teamEdit.removeMapPreferences();
		await isNotVisible(teamEdit.locators.removeMapPreferencesButton);

		// the form re-syncs in place, so a following save can't restore what was removed
		await expect(teamEdit.maps.preferenceRadio("SZ", "Neutral")).toBeChecked();
		await expect(teamEdit.maps.preferenceRadio("TW", "Neutral")).toBeChecked();
		await teamEdit.maps.selectModeTab("SZ");
		await expect(teamEdit.maps.mapButton("SZ", 1)).toHaveAttribute(
			"aria-pressed",
			"false",
		);

		await teamEdit.goto(customUrl);
		await expect(teamEdit.maps.preferenceRadio("SZ", "Neutral")).toBeChecked();
		await isNotVisible(teamEdit.locators.removeMapPreferencesButton);
	});

	test("kicks a member & changes a role", async ({ page, factories }) => {
		const { customUrl, members } = await createFullTeam(factories);
		const kicked = members[ROSTER_SIZE - 1];

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		await expect(team.ownerBadge(ADMIN_ID)).toBeVisible();

		const roster = await team.openManageRoster();
		await roster.memberRow(0).selectRole("SUPPORT");

		const lastMember = roster.memberRow(ROSTER_SIZE - 1);
		await expect(lastMember.locators.row).toBeVisible();
		await lastMember.remove();
		await isNotVisible(lastMember.locators.row);

		await roster.save();

		await team.goto(customUrl);

		await expect(team.memberRole(0)).toHaveText("Support");
		await expect(team.locators.members).toHaveCount(ROSTER_SIZE - 1);
		await expect(team.member(kicked.username)).toHaveCount(0);
	});

	test("sets a custom role for a member", async ({ page, factories }) => {
		const { customUrl } = await createFullTeam(factories);

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		const roster = await team.openManageRoster();
		await roster.memberRow(1).setCustomRole("Strategist", "OTHER");
		await roster.save();

		await team.goto(customUrl);

		// custom role is classified as "OTHER" so it lives under the "Other" tab
		await team.locators.otherRolesTab.click();
		await expect(team.customRole("Strategist")).toBeVisible();
	});

	test("reorders members via move buttons", async ({ page, factories }) => {
		const { customUrl, members } = await createFullTeam(factories);
		const firstName = members[0].username;
		const secondName = members[1].username;

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		const roster = await team.openManageRoster();
		const firstRow = roster.memberRow(0);
		const secondRow = roster.memberRow(1);
		const lastRow = roster.memberRow(ROSTER_SIZE - 1);

		await expect(firstRow.locators.username).toHaveText(firstName);
		await expect(secondRow.locators.username).toHaveText(secondName);

		// the first member can't move up and the last can't move down
		await expect(firstRow.locators.moveUpButton).toBeDisabled();
		await expect(lastRow.locators.moveDownButton).toBeDisabled();

		await firstRow.moveDown();

		await expect(firstRow.locators.username).toHaveText(secondName);
		await expect(secondRow.locators.username).toHaveText(firstName);

		await roster.save();

		await team.goto(customUrl);
		await team.openManageRoster();

		await expect(firstRow.locators.username).toHaveText(secondName);
	});

	test("shows a finalized tournament placement on the results page", async ({
		page,
		factories,
	}) => {
		const teammates = await factories.UserFactory.createMany(ROSTER_SIZE - 1);
		const memberUserIds = [
			ADMIN_ID,
			...teammates.map((teammate) => teammate.id),
		];
		const { id: teamId, customUrl } = await factories.TeamFactory.create({
			name: TEAM_NAME,
			memberUserIds,
		});

		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			name: TOURNAMENT_NAME,
		});
		// the first team registered is the top seed, which a played out bracket has winning
		await factories.TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds,
				team: { name: TEAM_NAME, prefersNotToHost: 0, teamId },
			},
			{ isCheckedIn: true },
		);
		const opponents = await factories.UserFactory.createMany(ROSTER_SIZE);
		await factories.TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: opponents.map((opponent) => opponent.id),
			},
			{ isCheckedIn: true },
		);
		await factories.TournamentFactory.playOut(tournament.id, "all");

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		const results = await team.openResults();
		await expect(page).toHaveURL(/\/results/);

		await expect(results.resultRow(TOURNAMENT_NAME)).toContainText("/ 2");
		await expect(results.placement(TOURNAMENT_NAME, "1st")).toBeVisible();
	});

	test("deletes team", async ({ page, factories }) => {
		const { customUrl } = await factories.TeamFactory.create({
			name: TEAM_NAME,
			memberUserIds: [ADMIN_ID],
		});

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		await team.openActionsMenu();
		await team.delete();

		await expect(page).toHaveURL("/");
		await expect(new FrontPage(page).locators.welcomeBanner).toBeVisible();

		const deletedTeamPage = await page.request.get(teamPage(customUrl));
		expect(deletedTeamPage.status()).toBe(404);
	});

	test("resets invite code voiding the old link, joins team, leaves, rejoins", async ({
		page,
		factories,
	}) => {
		const { customUrl } = await factories.TeamFactory.create({
			name: TEAM_NAME,
			memberUserIds: [ADMIN_ID],
		});

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		const roster = await team.openManageRoster();
		const oldInviteLink = await roster.inviteLink();

		await roster.resetInviteLink();

		await expect(roster.locators.inviteLink).not.toHaveText(oldInviteLink);
		const newInviteLink = await roster.inviteLink();

		await impersonate(page, NZAP_TEST_ID);

		const join = new JoinTeamPage(page);
		await join.goto(oldInviteLink);
		await expect(join.locators.wrongInviteCodeText).toBeVisible();
		await isNotVisible(join.locators.joinButton);

		await join.goto(newInviteLink);
		await join.join();

		await team.openActionsMenu();
		await team.leave();

		await join.goto(newInviteLink);
		await join.join();

		await team.openActionsMenu();
		await expect(team.locators.leaveTeamButton).toBeVisible();
	});

	test("joins a secondary team, makes main team & leaves making the secondary team the main one", async ({
		page,
		factories,
	}) => {
		await factories.TeamFactory.create({
			name: TEAM_NAME,
			memberUserIds: [ADMIN_ID],
		});
		const secondaryTeamOwner = await factories.UserFactory.create();
		const { customUrl: secondaryCustomUrl } =
			await factories.TeamFactory.create({
				name: SECONDARY_TEAM_NAME,
				memberUserIds: [secondaryTeamOwner.id],
			});

		await impersonate(page, secondaryTeamOwner.id);

		const secondaryTeam = new TeamPage(page);
		await secondaryTeam.goto(secondaryCustomUrl);

		const roster = await secondaryTeam.openManageRoster();
		const inviteLink = await roster.inviteLink();

		await impersonate(page, ADMIN_ID);

		const join = new JoinTeamPage(page);
		await join.goto(inviteLink);
		await join.join();

		await secondaryTeam.openActionsMenu();
		await secondaryTeam.makeMainTeam();

		const user = new UserPage(page);
		await user.goto(ADMIN_ID);

		await expect(user.teamLinks()).toHaveCount(2);
		await expect(user.teamLinks().first()).not.toContainText(TEAM_NAME);

		const mainTeam = await user.openMainTeam();

		await mainTeam.openActionsMenu();
		await expect(mainTeam.locators.mainTeamIndicator).toBeVisible();
		await mainTeam.leave();

		await user.goto(ADMIN_ID);

		await expect(user.teamLinks()).toHaveCount(1);
		await expect(user.teamLinks().first()).toContainText(TEAM_NAME);
	});

	test("makes another user editor, who can edit the page & becomes owner after the original leaves", async ({
		page,
		factories,
	}) => {
		const { customUrl } = await factories.TeamFactory.create({
			name: TEAM_NAME,
			memberUserIds: [ADMIN_ID, NZAP_TEST_ID],
		});

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		const roster = await team.openManageRoster();
		// the owner has no editor toggle, so the first one belongs to N-ZAP
		await roster.makeEditor(0);
		await roster.save();

		await impersonate(page, NZAP_TEST_ID);

		const teamEdit = new TeamEditPage(page);
		await teamEdit.goto(customUrl);
		await teamEdit.form.fill("bio", "from editor");
		await teamEdit.form.submit();

		await expect(page).toHaveURL(new RegExp(customUrl));
		await expect(team.locators.bio).toHaveText("from editor");

		await impersonate(page, ADMIN_ID);
		await team.goto(customUrl);

		await team.openActionsMenu();
		await team.startLeaving();
		await expect(team.locators.confirmDialog).toContainText(
			"New owner will be N-ZAP",
		);
		await team.confirmLeaving();

		await expect(team.ownerBadge(NZAP_TEST_ID)).toBeVisible();
		await isNotVisible(team.locators.actionsMenuButton);
	});

	test("transfers ownership to another member, the old owner staying on as an editor", async ({
		page,
		factories,
	}) => {
		const otherMember = await factories.UserFactory.create();
		const { customUrl } = await factories.TeamFactory.create({
			name: TEAM_NAME,
			memberUserIds: [ADMIN_ID, otherMember.id, NZAP_TEST_ID],
		});

		await impersonate(page, ADMIN_ID);

		const team = new TeamPage(page);
		await team.goto(customUrl);

		await team.openActionsMenu();
		await team.transferOwnership("N-ZAP");

		await team.ownerCrown(NZAP_TEST_ID).click();
		await expect(team.locators.ownerExplanation).toBeVisible();
		await isNotVisible(team.ownerBadge(ADMIN_ID));
		await expect(team.locators.editTeamButton).toBeVisible();

		await team.openActionsMenu();
		await expect(team.locators.leaveTeamButton).toBeVisible();
		await isNotVisible(team.locators.transferOwnershipButton);
		await isNotVisible(team.locators.deleteTeamButton);
	});
});

/** A team of the admin and three others, the admin its owner. `members` are in roster order. */
async function createFullTeam(factories: Factories) {
	const teammates = await factories.UserFactory.createMany(
		ROSTER_SIZE - 1,
		(index) => ({ defaultName: `Teammate ${index + 1}` }),
	);
	const members = [
		{ id: ADMIN_ID, username: "Sendou" },
		...teammates.map((teammate, index) => ({
			id: teammate.id,
			username: `Teammate ${index + 1}`,
		})),
	];

	const team = await factories.TeamFactory.create({
		name: TEAM_NAME,
		memberUserIds: members.map((member) => member.id),
	});

	return { ...team, members };
}
