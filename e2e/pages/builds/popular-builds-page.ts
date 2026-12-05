import type { Page } from "@playwright/test";
import type { Ability } from "~/modules/in-game-lists/types";

export class PopularBuildsPage {
	private readonly page: Page;

	constructor(page: Page) {
		this.page = page;
	}

	placement(nth: number) {
		return this.page.getByText(`#${nth}`, { exact: true });
	}

	playersCount(count: number) {
		return this.page.getByText(`${count} players`, { exact: true });
	}

	buildAbility({ rank, ability }: { rank: number; ability: Ability }) {
		return this.page
			.getByRole("listitem")
			.filter({ has: this.placement(rank) })
			.getByTestId(`${ability}-ability`);
	}
}
