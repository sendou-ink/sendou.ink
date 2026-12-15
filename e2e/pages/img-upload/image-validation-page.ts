import type { Page } from "@playwright/test";
import { navigate, waitForRenderedSearch } from "../../helpers/playwright";

const ADMIN_PAGE = "/admin";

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
			imagesTab: this.page.getByRole("tab", { name: /^Images/ }),
		};
	}

	/** Opens `/admin` and switches to the Images tab the way staff get there, so the tab isn't in the loaded URL. */
	async goto() {
		await navigate({ page: this.page, url: ADMIN_PAGE });
		await this.locators.imagesTab.click();
		await waitForRenderedSearch(this.page, "tab=IMAGES");
	}

	async approveAll() {
		await this.locators.approveAllButton.click();
	}
}
