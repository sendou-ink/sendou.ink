import type { Page } from "@playwright/test";
import { navigate } from "../../helpers/playwright";

const IMAGE_VALIDATION_PAGE = "/admin?tab=IMAGES";

/** The Images tab of `/admin`, where staff approve user submitted images. */
export class ImageValidationPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			images: this.page.getByTestId("image-to-validate"),
			approveAllButton: this.page.getByRole("button", {
				name: /All .* above ok/,
			}),
			allValidatedText: this.page.getByText("All validated!"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: IMAGE_VALIDATION_PAGE });
	}

	async approveAll() {
		await this.locators.approveAllButton.click();
	}
}
