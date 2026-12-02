import type { Page } from "@playwright/test";
import {
	type BuildSort,
	DEFAULT_BUILD_SORT,
} from "~/features/user-page/user-page-constants";
import { invariant } from "~/utils/invariant";
import { userBuildsPage } from "~/utils/urls";
import {
	modalClickConfirmButton,
	navigate,
	submit,
} from "../../helpers/playwright";
import { BuildCard } from "./build-card";
import { BuildFilters } from "./build-filters";
import { BuildFormPage } from "./build-form-page";

/** A user's builds page, `/u/:identifier/builds`. */
export class UserBuildsPage {
	private readonly page: Page;
	readonly filters;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.filters = new BuildFilters(page);
		this.locators = {
			changeSortingButton: page.getByTestId("change-sorting-button"),
			buildCards: page.getByTestId("build-card"),
			editBuildLinks: page.getByTestId("edit-build"),
			deleteBuildButtons: page.getByTestId("delete-build"),
			nextPageButton: page.getByRole("button", { name: "Next page" }),
		};
	}

	/** Goes to the next page of builds. */
	async nextPage() {
		await this.locators.nextPageButton.click();
	}

	async goto(userId: number) {
		await navigate({ page: this.page, url: userBuildsPage({ id: userId }) });
	}

	buildCard(nth: number) {
		return new BuildCard(this.locators.buildCards.nth(nth));
	}

	/** Id of the nth build, read from its edit link (so only on the author's own page). */
	async buildId(nth: number) {
		const href = await this.locators.editBuildLinks
			.nth(nth)
			.getAttribute("href");
		invariant(href, "edit-build link missing href");
		const match = href.match(/buildId=(\d+)/);
		invariant(match, `buildId not found in href: ${href}`);
		return Number(match[1]);
	}

	/** Opens the nth build in the build form. */
	async editBuild(nth: number) {
		await this.locators.editBuildLinks.nth(nth).click();
		return new BuildFormPage(this.page);
	}

	/** Replaces the default sorts with the single given sort via the sorting dialog. */
	async changeSortingTo(sort: BuildSort) {
		await this.locators.changeSortingButton.click();

		const dialog = this.page.getByRole("dialog");
		for (const _ of DEFAULT_BUILD_SORT) {
			await dialog.getByTestId("remove-sorting-button").first().click();
		}
		await dialog.getByTestId(`add-sorting-${sort}`).click();

		await submit(this.page);
	}

	/** Deletes the nth build, confirming the dialog. */
	async deleteBuild(nth: number) {
		await this.locators.deleteBuildButtons.nth(nth).click();
		await modalClickConfirmButton(this.page);
	}
}
