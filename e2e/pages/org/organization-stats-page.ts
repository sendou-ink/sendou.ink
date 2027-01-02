import type { Page } from "@playwright/test";

export class OrganizationStatsPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			establishedStatus: page.getByRole("progressbar", {
				name: "Established status",
			}),
		};
	}

	/** The month's row of the participant breakdown, e.g. "Jul 2026". */
	monthRow(month: Temporal.PlainYearMonth) {
		return this.page.getByRole("progressbar", {
			name: month
				.toPlainDate({ day: 1 })
				.toLocaleString("en-US", { month: "short", year: "numeric" }),
		});
	}
}
