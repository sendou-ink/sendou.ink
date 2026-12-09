import type { Page } from "@playwright/test";
import { teamPage } from "~/utils/urls";
import {
	modalClickConfirmButton,
	navigate,
	waitForPOSTResponse,
} from "../../helpers/playwright";
import { TeamEditPage } from "./team-edit-page";
import { TeamResultsPage } from "./team-results-page";
import { TeamRosterPage } from "./team-roster-page";
import { TeamSchedulePage } from "./team-schedule-page";

export class TeamPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			bio: page.getByTestId("team-bio"),
			bskyLink: page.getByTestId("bsky-link").first(),
			manageRosterButton: page.getByTestId("manage-roster-button"),
			editTeamButton: page.getByTestId("edit-team-button"),
			actionsMenuButton: page.getByTestId("team-actions-menu-button"),
			mainTeamIndicator: page.getByTestId("main-team-indicator"),
			makeMainTeamButton: page.getByTestId("make-main-team-button"),
			leaveTeamButton: page.getByTestId("leave-team-button"),
			deleteTeamButton: page.getByTestId("delete-team-button"),
			transferOwnershipButton: page.getByTestId("transfer-ownership-button"),
			newOwnerSelect: page.getByTestId("new-owner-select"),
			confirmTransferOwnershipButton: page.getByTestId(
				"confirm-transfer-ownership-button",
			),
			scheduleButton: page.getByTestId("team-schedule-button"),
			otherRolesTab: page.getByRole("tab", { name: /Other/ }),
			confirmDialog: page.getByRole("dialog"),
			resultsBannerLink: page.getByRole("link", { name: /View \d+ results?/ }),
			/** One per member of the roster, holding their avatar and name. */
			members: page.locator("[class*='memberAvatarNameContainer']"),
			/** The popover the owner's crown opens. */
			ownerExplanation: page.getByText("Owner of the team"),
		};
	}

	async goto(customUrl: string) {
		await navigate({ page: this.page, url: teamPage(customUrl) });
	}

	/** The team's name in the banner, laid out separately for narrow and wide viewports. */
	name(teamName: string) {
		return this.page
			.getByRole("main")
			.getByText(teamName, { exact: true })
			.filter({ visible: true });
	}

	member(username: string) {
		return this.locators.members.filter({ hasText: username });
	}

	memberRole(nth: number) {
		return this.page.getByTestId(`member-row-role-${nth}`);
	}

	ownerBadge(userId: number) {
		return this.page.getByTestId(`member-owner-${userId}`);
	}

	/** Opens the popover explaining what the owner can do when clicked. */
	ownerCrown(userId: number) {
		return this.ownerBadge(userId).getByTestId("owner-crown-button");
	}

	customRole(name: string) {
		return this.page.getByText(name).first();
	}

	async openManageRoster() {
		await this.locators.manageRosterButton.click();
		return new TeamRosterPage(this.page);
	}

	async openEdit() {
		await this.locators.editTeamButton.click();
		return new TeamEditPage(this.page);
	}

	async openResults() {
		await this.locators.resultsBannerLink.click();
		return new TeamResultsPage(this.page);
	}

	async openSchedule() {
		await this.locators.scheduleButton.click();
		return new TeamSchedulePage(this.page);
	}

	async openActionsMenu() {
		await this.locators.actionsMenuButton.click();
	}

	/** Requires the actions menu to be open. */
	async makeMainTeam() {
		await waitForPOSTResponse(this.page, () =>
			this.locators.makeMainTeamButton.click(),
		);
	}

	/** Opens the leave confirmation dialog, naming the new owner if the leaver owns the team. Requires the actions menu to be open. */
	async startLeaving() {
		await this.locators.leaveTeamButton.click();
	}

	async confirmLeaving() {
		await modalClickConfirmButton(this.page);
	}

	/** Requires the actions menu to be open. */
	async leave() {
		await this.startLeaving();
		await this.confirmLeaving();
	}

	/** Requires the actions menu to be open. */
	async transferOwnership(newOwnerUsername: string) {
		await this.locators.transferOwnershipButton.click();
		await this.locators.newOwnerSelect.click();
		await this.page
			.getByRole("option", { name: newOwnerUsername, exact: true })
			.click();
		await waitForPOSTResponse(this.page, () =>
			this.locators.confirmTransferOwnershipButton.click(),
		);
	}

	/** Requires the actions menu to be open. */
	async delete() {
		await this.locators.deleteTeamButton.click();
		await modalClickConfirmButton(this.page);
	}
}
