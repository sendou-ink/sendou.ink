import type { Page } from "@playwright/test";
import { tournamentAdminPage } from "~/utils/urls";
import { dragAndDrop, navigate, submit } from "../../helpers/playwright";
import { UserCard } from "../user/user-card";

export class TournamentSeedsPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			setAbDivisionsButton: page.getByTestId("set-ab-divisions"),
			abDivisionRadioGroups: page.getByTestId("ab-division-radio-group"),
		};
	}

	async goto(tournamentId: number) {
		await navigate({
			page: this.page,
			url: `${tournamentAdminPage(tournamentId)}/seeds`,
		});
	}

	teamHandle(tournamentTeamId: number) {
		return this.page.getByTestId(`seed-team-${tournamentTeamId}-handle`);
	}

	/** Opens the card of a player on a listed team. */
	openUserCard(username: string) {
		return UserCard.open(
			this.page,
			this.page.getByRole("button", { name: username, exact: true }),
		);
	}

	/** Drags a team to the spot of another team in the seeding list. */
	dragTeamTo(tournamentTeamId: number, targetTournamentTeamId: number) {
		return dragAndDrop(this.page, {
			from: this.teamHandle(tournamentTeamId),
			to: this.teamHandle(targetTournamentTeamId),
		});
	}

	save() {
		return submit(this.page);
	}

	async openAbDivisionsDialog() {
		await this.locators.setAbDivisionsButton.click();
	}

	async openStartingBracketsDialog() {
		await this.page.getByTestId("set-starting-brackets").click();
	}

	async setStartingBracket(nth: number, bracketName: string) {
		await this.page
			.getByTestId("starting-bracket-select")
			.nth(nth)
			.selectOption(bracketName);
	}

	saveStartingBrackets() {
		return submit(this.page, "set-starting-brackets-submit-button");
	}

	async assignAbDivision(nth: number, division: "A" | "B") {
		await this.locators.abDivisionRadioGroups
			.nth(nth)
			.getByText(division, { exact: true })
			.click();
	}

	saveAbDivisions() {
		return submit(this.page, "set-ab-divisions-submit-button");
	}
}
