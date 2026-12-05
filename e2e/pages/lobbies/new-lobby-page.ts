import type { Page } from "@playwright/test";
import { newLobbySchema } from "~/features/lobbies/lobbies-schemas";
import { newLobbyPage } from "~/utils/urls";
import { navigate, selectTournament, submit } from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";

const LOBBY_PAGE_PATHNAME = /^\/lobbies\/\d+$/;

/** The form making a new lobby. */
export class NewLobbyPage {
	private readonly page: Page;
	readonly form;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.form = createFormHelpers(page, newLobbySchema);
		this.locators = {
			friendCodeNeededText: page.getByText(
				"Set your friend code to make a lobby.",
			),
			noPermissionsText: page.getByText("No permissions to add lobbies."),
		};
	}

	/** Opens the new lobby form. */
	async goto() {
		await navigate({ page: this.page, url: newLobbyPage() });
	}

	/** Picks who sees the lobby, by the option's label. */
	async selectVisibility(label: string) {
		await this.page.getByLabel("Visibility").selectOption({ label });
	}

	/** Picks the weapon randomizer, by its chip's label. */
	async selectWeaponRandomizer(label: "Off" | "Chaotic" | "Balanced") {
		await this.page.getByText(label, { exact: true }).click();
	}

	/** Plays the sets on the map pool of the tournament found by the name. */
	async selectTournamentMaps(tournamentName: string) {
		await this.form.select("maps", "TOURNAMENT");
		await selectTournament({ page: this.page, query: tournamentName });
	}

	/** Makes the lobby, the maker becoming its host and landing on its page. Returns the lobby's id. */
	async save() {
		await submit(this.page);
		await this.page.waitForURL((url) => LOBBY_PAGE_PATHNAME.test(url.pathname));

		return Number(new URL(this.page.url()).pathname.split("/").at(-1));
	}
}
