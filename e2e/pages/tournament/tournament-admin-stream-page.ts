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
			estimatedTeams: page.getByTestId("estimated-team"),
			teamSearch: page.getByTestId("upcoming-team-search"),
			roundSelect: page
				.getByTestId("upcoming-round-select")
				.getByRole("button"),
			castAccounts: page.getByTestId("cast-accounts"),
			nextMatchBlockedInfo: page.getByTestId("next-match-blocked-info"),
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

	/** Opens the form behind the list of the channels already set. */
	async editAccounts() {
		await this.page.getByTestId("edit-cast-accounts-button").click();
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

	/** The note naming the LAN station that plays the channel's queue. */
	stationNote(twitchAccount: string) {
		return this.queue(twitchAccount).getByTestId("stream-station-note");
	}

	/** The channel's on-stream match, absent while nothing is on stream. */
	onStreamEntry(twitchAccount: string) {
		return this.queue(twitchAccount).getByTestId("on-stream-entry");
	}

	/** The actions menu button of the channel's on-stream match. */
	onStreamActionsButton(twitchAccount: string) {
		return this.onStreamEntry(twitchAccount).getByTestId(
			"on-stream-actions-button",
		);
	}

	/** The channel's queued matches after the on-stream one, in queue order. */
	entries(twitchAccount: string) {
		return this.queue(twitchAccount).getByTestId("stream-queue-entry");
	}

	/** The held marker of the nth queued match, absent unless it is held. */
	heldButton(twitchAccount: string, nth: number) {
		return this.entries(twitchAccount).nth(nth).getByTestId("held-button");
	}

	/** The held markers of every queued match. */
	heldButtons(twitchAccount: string) {
		return this.entries(twitchAccount).getByTestId("held-button");
	}

	moveUp(twitchAccount: string, nth: number) {
		return submit(
			this.page,
			this.entries(twitchAccount).nth(nth).getByTestId("move-up-button"),
		);
	}

	/** Lets the teams of the nth queued match, which is held, play it. */
	async letThemPlay(twitchAccount: string, nth: number) {
		await this.heldButton(twitchAccount, nth).click();
		await submit(
			this.page,
			this.page.getByTestId("release-button").filter({ visible: true }),
		);
	}

	/** Puts the nth queued match on stream from its menu. */
	async putOnStream(twitchAccount: string, nth: number) {
		await this.entries(twitchAccount)
			.nth(nth)
			.getByTestId("entry-actions-button")
			.click();
		await submit(
			this.page,
			this.page.getByTestId("put-on-stream-button").filter({ visible: true }),
		);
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

	/** Presses Next match when it has nothing to put on stream, which opens why instead. */
	async pressBlockedNextMatch(twitchAccount: string) {
		await this.page.getByTestId(`next-match-${twitchAccount}-button`).click();
	}

	/** Shows only the upcoming rounds of this name. */
	async filterRound(name: string) {
		await this.locators.roundSelect.click();
		await this.page.getByRole("option", { name, exact: true }).click();
	}

	/** Absent on a channel whose queue a LAN station plays. */
	nextMatchButton(twitchAccount: string) {
		return this.page.getByTestId(`next-match-${twitchAccount}-button`);
	}

	nextMatch(twitchAccount: string) {
		return submit(this.page, `next-match-${twitchAccount}-button`);
	}
}
