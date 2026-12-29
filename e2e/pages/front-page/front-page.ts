import type { Page } from "@playwright/test";
import { navigate } from "../../helpers/playwright";
import { WelcomePage } from "../user/welcome-page";

export class FrontPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			welcomeBanner: page.getByRole("link", {
				name: "New to competitive Splatoon? Start here!",
			}),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: "/" });
	}

	/** Opens the page without waiting for it to hydrate, for a test holding its scripts back. */
	async gotoWithoutHydrating() {
		await this.page.goto("/", { waitUntil: "domcontentloaded" });
	}

	async openWelcomeBanner() {
		await this.locators.welcomeBanner.click();
		return new WelcomePage(this.page);
	}
}
