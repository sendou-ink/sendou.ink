import type { Page } from "@playwright/test";
import { navigate, submit } from "../../helpers/playwright";
import { TeamPage } from "./team-page";

export class JoinTeamPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			joinButton: page.getByRole("button", { name: "Join", exact: true }),
			/** Shown in place of the join button when the link's code is not the team's current one. */
			wrongInviteCodeText: page.getByText("Invite code is wrong."),
		};
	}

	/** Takes the whole invite link as shown on the roster page. */
	async goto(inviteLink: string) {
		await navigate({ page: this.page, url: inviteLink });
	}

	async join() {
		await submit(this.page, this.locators.joinButton);
		return new TeamPage(this.page);
	}
}
