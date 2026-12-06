import type { Page } from "@playwright/test";
import type { Tables } from "~/db/tables";
import { calendarEventPage } from "~/utils/urls";
import { modalClickConfirmButton, navigate } from "../../helpers/playwright";
import { CalendarNewEventPage } from "./calendar-new-event-page";

/** `/calendar/:id` */
export class CalendarEventPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			resultRows: page.getByRole("row"),
			editButton: page.getByRole("link", { name: "Edit" }),
			deleteButton: page.getByRole("button", { name: "Delete event" }),
			reportWinnersButton: page.getByRole("link", { name: "Report winners" }),
			/** Where a LAN is held: the venue's name and address. */
			venueInfo: page.getByTestId("venue-info"),
		};
	}

	async goto(eventId: Tables["CalendarEvent"]["id"]) {
		await navigate({ page: this.page, url: calendarEventPage(eventId) });
	}

	/** The row of a reported team in the results table. */
	resultRow(teamName: string) {
		return this.locators.resultRows.filter({ hasText: teamName });
	}

	/** Matched on the machine-readable ISO attribute, making it timezone-agnostic. */
	startTime(date: Date) {
		return this.page.locator(`time[datetime="${date.toISOString()}"]`);
	}

	/** Opens the event's form for editing. */
	async openEdit() {
		await this.locators.editButton.click();
		return new CalendarNewEventPage(this.page);
	}

	/** Lands on the calendar page. */
	async delete() {
		await this.locators.deleteButton.click();
		await modalClickConfirmButton(this.page);
	}
}
