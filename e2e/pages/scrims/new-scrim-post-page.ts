import type { Page } from "@playwright/test";
import { scrimsNewFormSchema } from "~/features/scrims/scrims-schemas";
import { newScrimPostPage } from "~/utils/urls";
import {
	navigate,
	selectTournament,
	selectUser,
	submit,
} from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";

export class NewScrimPostPage {
	private readonly page: Page;
	readonly form;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.form = createFormHelpers(page, scrimsNewFormSchema);
		this.locators = {
			scheduleSlots: page.getByTestId("scrim-schedule-slot"),
			scheduleUnknown: page.getByTestId("scrim-schedule-unknown"),
			flexibility: page.getByLabel("Start time flexibility"),
			// the chip radio input is visually hidden, so the label is what clicks
			nextWeekToggle: page.locator(
				'label[for="chip-radio-scrim-schedule-week-next"]',
			),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: newScrimPostPage() });
	}

	async gotoWithoutHydrating() {
		await this.page.goto(newScrimPostPage(), { waitUntil: "commit" });
	}

	/** Posts as a pick-up instead of as a team, the author being its first user. */
	async selectPickupUsers(userNames: string[]) {
		await this.selectWith("Pick-up");

		for (const [index, userName] of userNames.entries()) {
			await selectUser({
				page: this.page,
				labelName: `User ${index + 2}`,
				userName,
			});
		}
	}

	async selectSavedPickup(userNames: string[]) {
		await this.selectWith(`Pick-up ${userNames.join(", ")}`);
	}

	private async selectWith(optionName: string) {
		await this.page.getByLabel("With").click();
		await this.page
			.getByRole("option", { name: optionName, exact: true })
			.click();
	}

	/** The user field of the pick-up member, counting the author as the first one. */
	pickupUser(nth: number) {
		return this.page.getByLabel(`User ${nth}`);
	}

	get startInput() {
		return this.page.getByLabel(/^Start *\*?$/);
	}

	async selectVisibility(associationName: string) {
		await this.page
			.getByLabel("Visibility")
			.selectOption({ label: associationName });
	}

	async selectTournamentMaps(tournamentName: string) {
		await this.form.select("maps", "TOURNAMENT");
		await selectTournament({ page: this.page, query: tournamentName });
	}

	async save() {
		await submit(this.page);
	}
}
