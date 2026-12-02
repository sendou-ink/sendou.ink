import type { Page } from "@playwright/test";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { BUILDS_PAGE } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";

/** `/builds`, every weapon linking to its builds. */
export class BuildsPage {
	private readonly page: Page;

	constructor(page: Page) {
		this.page = page;
	}

	async goto() {
		await navigate({ page: this.page, url: BUILDS_PAGE });
	}

	categoryLink(name: string) {
		return this.page.getByRole("main").getByRole("link", { name, exact: true });
	}

	/** The weapon's link, its build count next to its name. */
	weaponLink(weaponSplId: MainWeaponId) {
		return this.page.getByTestId(`weapon-${weaponSplId}-link`);
	}

	/** Opens `/builds` and goes on to the weapon's builds from there. */
	async openWeapon(weaponSplId: MainWeaponId) {
		await this.goto();
		await this.weaponLink(weaponSplId).click();
	}
}
