import type { Page } from "@playwright/test";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { tournamentTeamPage } from "~/utils/urls";
import { expect, navigate } from "../../helpers/playwright";

export class TournamentTeamPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			memberNames: page.getByTestId("team-member-name"),
		};
	}

	async goto(tournamentId: number, tournamentTeamId: number) {
		await navigate({
			page: this.page,
			url: tournamentTeamPage({ tournamentId, tournamentTeamId }),
		});
	}

	/** Copies the sub invite link of the own team and reads it off the clipboard, once the copy has landed there. */
	async copySubInviteLink(): Promise<string> {
		await this.page.getByTestId("add-sub-button").click();
		await this.page.getByTestId("copy-invite-link-button").click();

		const readClipboard = () =>
			this.page.evaluate(() => navigator.clipboard.readText());
		await expect.poll(readClipboard).toContain("/join?code=");

		return readClipboard();
	}

	memberNamed(name: string) {
		return this.locators.memberNames.filter({ hasText: name });
	}

	/** A map of the team's counterpick map pool, shown to organizers before the tournament starts. */
	mapPoolStage(mode: ModeShort, stageId: StageId) {
		return this.page.getByTestId(`team-map-pool-${mode}-${stageId}`);
	}
}
