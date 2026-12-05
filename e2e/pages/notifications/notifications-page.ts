import type { Page } from "@playwright/test";
import { NOTIFICATIONS_URL } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";

/** `/notifications` */
export class NotificationsPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		// scoped to the page content: the layout's notification popover has the same heading and items
		const main = this.page.getByRole("main");
		this.locators = {
			heading: main.getByRole("heading", { name: "Notifications" }),
			items: main.getByTestId("notification-item"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: NOTIFICATIONS_URL });
	}
}
