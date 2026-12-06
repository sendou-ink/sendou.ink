import type { Page } from "@playwright/test";
import { SENDOUQ_STREAMS_PAGE } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";

export class QStreamsPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			noStreamsText: page.getByText("No streamed matches currently"),
			screenBannedMarks: page.getByTestId("stream-screen-banned"),
			screenAllowedMarks: page.getByTestId("stream-screen-allowed"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: SENDOUQ_STREAMS_PAGE });
	}

	streamer(username: string) {
		return this.page.getByRole("button", { name: username });
	}

	matchLink(matchId: number) {
		return this.page.getByRole("link", { name: `#${matchId}`, exact: true });
	}

	platformLink(platformName: "Twitch" | "YouTube") {
		return this.page.getByRole("link", { name: platformName, exact: true });
	}

	viewerCount(count: number) {
		return this.page.getByText(String(count), { exact: true });
	}
}
