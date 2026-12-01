import type { Page } from "@playwright/test";
import { tournamentAdminPage } from "~/utils/urls";
import { navigate, submit } from "../../helpers/playwright";

/** `/to/:id/admin/stream` — the channels' stream queues and the cast accounts form. */
export class TournamentAdminStreamPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			accountInputs: page.getByPlaceholder("dappleproductions"),
			addAccountButton: page.getByRole("button", { name: "Add", exact: true }),
			upcomingMatches: page.getByTestId("upcoming-match"),
		};
	}

	async goto(tournamentId: number) {
		await navigate({
			page: this.page,
			url: `${tournamentAdminPage(tournamentId)}/stream`,
		});
	}

	accountInput(nth: number) {
		return this.locators.accountInputs.nth(nth);
	}

	/** An empty array field already renders one placeholder input to fill. */
	async fillAccount(nth: number, account: string) {
		await this.accountInput(nth).fill(account);
	}

	async addAccountField() {
		await this.locators.addAccountButton.click();
	}

	save() {
		return submit(this.page, "save-cast-accounts-button");
	}

	/** The queue of the channel of a Twitch account, its on-stream entry first. */
	queue(twitchAccount: string) {
		return this.page.getByTestId(`stream-queue-${twitchAccount}`);
	}

	/** The channel's on-stream match, absent while nothing is on stream. */
	onStreamEntry(twitchAccount: string) {
		return this.queue(twitchAccount).getByTestId("on-stream-entry");
	}

	/** Queues the nth listed upcoming match, the tournament having only the channel of this Twitch account. */
	addUpcoming(nth: number, twitchAccount: string) {
		return submit(
			this.page,
			this.locators.upcomingMatches
				.nth(nth)
				.getByTestId(`add-to-queue-${twitchAccount}-button`),
		);
	}

	nextMatch(twitchAccount: string) {
		return submit(this.page, `next-match-${twitchAccount}-button`);
	}
}
