import type { Page } from "@playwright/test";
import { LAN_MAP_PAGE } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";

/** Draws nothing but loads instantly, the real OpenFreeMap style would fetch its tiles from the internet. */
const BLANK_MAP_STYLE = { version: 8, sources: {}, layers: [] };

/** `/calendar/lan-map`: the upcoming LANs as markers on a map, a marker opening a card that links to its event. */
export class LanMapPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			map: page.getByTestId("lan-map"),
			card: page.getByTestId("lan-card"),
			noLansText: page.getByText("No upcoming LANs"),
		};
	}

	async goto() {
		await this.stubMapStyle();
		await navigate({ page: this.page, url: LAN_MAP_PAGE });
	}

	/** Keeps the map off the internet. Call before the page opens when it is reached some other way than {@link goto}. */
	async stubMapStyle() {
		await this.page.route("https://tiles.openfreemap.org/**", (route) =>
			route.fulfill({ json: BLANK_MAP_STYLE }),
		);
	}

	/** The markers of LANs named so, a venue only having one for the next LAN it hosts. */
	marker(name: string | RegExp) {
		return this.locators.map.getByRole("button", { name });
	}

	/** The open card's link to the event of the LAN. */
	cardLink(name: string) {
		return this.locators.card.getByRole("link", { name });
	}

	/** Opens the card of a LAN from its marker. */
	async openCard(name: string) {
		await this.marker(name).click();
	}
}
