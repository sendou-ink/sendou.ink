import type { Page } from "@playwright/test";
import {
	calendarIcalFeed,
	calendarPage,
} from "~/features/calendar/calendar-urls";
import type { DayMonthYear } from "~/utils/schema";
import {
	expect,
	expectIsHydrated,
	navigate,
	waitForPOSTResponse,
} from "../../helpers/playwright";
import { LanMapPage } from "./lan-map-page";

const EVENT_TYPE_SWITCH_LABELS = {
	isSendou: "Only events hosted on sendou.ink",
	isRanked: "Only ranked events",
};

/** `/calendar` */
export class CalendarPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			tournamentCards: page.getByTestId("tournament-card"),
			hiddenEventsButtons: page.getByTestId("hidden-events-button"),
			clockHeaderTimes: page.getByTestId("clock-header-time"),
			todayHeader: page.getByTestId("today-header"),
			eventTypeFilterPill: page.getByTestId("event-type-filter"),
			addFilterButton: page.getByTestId("add-filter-button"),
			saveFiltersAsDefaultButton: page.getByTestId(
				"save-filters-as-default-button",
			),
			navigateButtons: page.getByTestId("calendar-navigate-button"),
			lanMapButton: page.getByTestId("lan-map-button"),
		};
	}

	/** Given a date, opens the calendar at that week instead of the current one. */
	async goto(dayMonthYear?: DayMonthYear) {
		await navigate({ page: this.page, url: calendarPage({ dayMonthYear }) });
	}

	tournamentCard(name: string) {
		return this.locators.tournamentCards.filter({ hasText: name });
	}

	tentativeTierPill(tournamentName: string) {
		return this.tournamentCard(tournamentName).getByTestId("tentative-tier");
	}

	confirmedTierPill(tournamentName: string) {
		return this.tournamentCard(tournamentName).getByTestId("confirmed-tier");
	}

	async reload() {
		await this.page.reload();
		await expectIsHydrated(this.page);
	}

	/** Adds the "Event type" filter pill, shown only while its filters differ from the defaults, with one of its switches turned on. */
	async addEventTypeFilter(name: keyof typeof EVENT_TYPE_SWITCH_LABELS) {
		await this.locators.addFilterButton.click();
		await this.page.getByTestId("menu-item-event-type-filter").click();
		// the switch shows what the URL says, so it only turns once the page has navigated: the pill tells when
		await this.page.getByText(EVENT_TYPE_SWITCH_LABELS[name]).click();
		await expect(this.locators.eventTypeFilterPill).toBeVisible();
		await this.page.keyboard.press("Escape");
	}

	/** Resets the "Event type" filter pill's filters, hiding the pill. */
	async removeEventTypeFilter() {
		await this.page.getByTestId("event-type-filter-remove").click();
	}

	/** Persists the current filters as the user's default. */
	async saveFiltersAsDefault() {
		await waitForPOSTResponse(this.page, () =>
			this.locators.saveFiltersAsDefaultButton.click(),
		);
	}

	/** Shows or hides the events the current filters hide, of the first time slot. */
	async toggleHiddenEvents() {
		await this.locators.hiddenEventsButtons.first().click();
	}

	/** Fetches the iCal feed directly, the way a subscribed calendar app does. */
	async fetchICalFeed() {
		const url = new URL(calendarIcalFeed());
		const response = await this.page.request.get(url.pathname + url.search);
		return { status: response.status(), body: await response.text() };
	}

	/** Shows the week before the one shown. */
	async navigatePrevious() {
		await this.locators.navigateButtons.first().click();
	}

	/** Shows the week after the one shown. */
	async navigateNext() {
		await this.locators.navigateButtons.nth(1).click();
	}

	/** Follows the link to the map of upcoming LANs. */
	async openLanMap() {
		const lanMap = new LanMapPage(this.page);
		await lanMap.stubMapStyle();
		await this.locators.lanMapButton.click();

		return lanMap;
	}
}
