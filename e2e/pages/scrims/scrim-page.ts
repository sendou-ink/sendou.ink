import type { Page } from "@playwright/test";
import {
	cancelScrimFormSchema,
	submitMapListFormSchema,
} from "~/features/scrims/scrims-schemas";
import { invariant } from "~/utils/invariant";
import { scrimPage } from "~/utils/urls";
import {
	expect,
	modalClickConfirmButton,
	navigate,
	setSwitch,
	submit,
} from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";
import { MatchActionTab } from "../match/match-action-tab";

type Side = "ALPHA" | "BRAVO";
type Tab = "rosters" | "action" | "result" | "stats";

const TAB_NAMES: Record<Tab, string> = {
	rosters: "Rosters",
	action: "Action",
	result: "Result",
	stats: "Stats",
};

/** The post's side is listed first on the action tab. */
const WINNER_OPTIONS = { ALPHA: 1, BRAVO: 2 } as const;

/** A booked scrim: its rosters, the map by map reporting and the resulting stats. */
export class ScrimPage {
	private readonly page: Page;
	readonly locators;
	/** Reporting the winner of the map being played. */
	readonly actionTab;
	readonly mapListForm;
	readonly cancelForm;

	constructor(page: Page) {
		this.page = page;
		this.actionTab = new MatchActionTab(page);
		this.mapListForm = createFormHelpers(page, submitMapListFormSchema, {
			submitTestId: "submit-map-list-button",
		});
		this.cancelForm = createFormHelpers(page, cancelScrimFormSchema, {
			submitTestId: "cancel-scrim-submit",
		});
		this.locators = {
			subtitle: page.getByText("Scheduled scrim"),
			mapListForm: page.getByTestId("scrim-map-list-form"),
			manageMapListsButton: page.getByRole("button", {
				name: /Manage map lists/i,
			}),
			/** The banner of the map waiting to be played, its mode and stage in its test id. */
			currentMap: page.getByTestId(/^banner-map-[A-Z]{2}-\d+$/),
			statsRoot: page.getByTestId("scrim-stats-root"),
			canceledBanner: page.getByText(/^Canceled by /),
		};
	}

	async goto(scrimId: number) {
		await navigate({ page: this.page, url: scrimPage(scrimId) });
	}

	async openTab(tab: Tab) {
		await this.page.getByRole("tab", { name: TAB_NAMES[tab] }).click();
	}

	mapListRow(side: Side) {
		return this.page.getByTestId(`map-list-row-${side}`);
	}

	/** Submits the map list with the source the form defaults to. */
	async submitMapList() {
		await this.mapListForm.submit();
	}

	async submitPoolMapList(serializedPool: string) {
		await this.page.getByRole("radio", { name: "Map pool" }).click();
		await this.page
			.getByRole("button", { name: "Paste from a map pool link" })
			.click();
		await this.page.getByLabel("Map pool link").fill(serializedPool);
		await this.submitMapList();
	}

	/** The map lists of both sides are behind a collapsed section while a map is being played. */
	async openMapListManager() {
		await this.locators.manageMapListsButton.click();
	}

	async removeOwnMapList(side: Side) {
		await this.mapListRow(side)
			.getByLabel(/Remove list/i)
			.click();
		await modalClickConfirmButton(this.page);
	}

	/** Which map is waiting to be played, as the mode and stage its banner is identified by. */
	async currentMapId() {
		await expect(this.locators.currentMap).toBeVisible();
		const mapId = await this.locators.currentMap.getAttribute("data-testid");
		invariant(mapId, "The banner of the map being played has no test id");

		return mapId;
	}

	/** The banner of the map waiting to be played, when it is the map of the id `currentMapId` gave. */
	mapBanner(mapId: string) {
		return this.page.getByTestId(mapId);
	}

	/** Reports the winner of the map waiting to be played, which generates the next one. */
	async reportMapWinner(winner: Side) {
		await this.actionTab.reportMapWinner(WINNER_OPTIONS[winner]);
	}

	/** Takes back the latest report, the map it generated going with it. */
	async undoMap() {
		await submit(this.page, "undo-map-button");
	}

	/** Replaces the map waiting to be played with a copy of the last reported one. */
	async replayMap() {
		await submit(this.page, "replay-map-button");
	}

	async cancel(reason: string) {
		await this.page.getByRole("button", { name: "Cancel" }).click();
		await this.cancelForm.fill("reason", reason);
		await submit(this.page, "cancel-scrim-submit");
	}

	/** Groups the stats by mode, counting maps outside the viewer's own pool too. */
	async showModeStatsOfAllMaps() {
		await this.locators.statsRoot.getByText("Mode", { exact: true }).click();
		await setSwitch(this.page.getByRole("switch"), false);
	}

	/** The maps won and lost that the stats table adds up to, from the viewer's point of view. */
	async statsTotals() {
		const sumOfColumn = async (nth: number) => {
			const cells = await this.locators.statsRoot
				.locator(`tbody tr td:nth-child(${nth})`)
				.allInnerTexts();

			return cells.reduce((total, cell) => total + Number(cell), 0);
		};

		return { wins: await sumOfColumn(2), losses: await sumOfColumn(3) };
	}
}
