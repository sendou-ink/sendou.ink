import fs from "node:fs/promises";
import type { Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { scannerSearchParams } from "~/features/scanner/scanner-search-params";
import { SCANNER_PAGE } from "~/utils/urls";
import { expect, expectIsHydrated, navigate } from "../../helpers/playwright";

/** The settings the scanner keeps in localStorage (`components/settings.ts`). */
const SETTINGS_STORAGE_KEY = "scanner:settings";

/** Loading the scanner assets and reading a video or a live screen outlast the default timeout. */
export const SCAN_TIMEOUT = 45_000;

/** `/scanner` */
export class ScannerPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		const main = page.getByRole("main");
		this.locators = {
			main,
			startCaptureButton: page.getByRole("button", { name: "Start capture" }),
			stopButton: main.getByRole("button", { name: "Stop", exact: true }),
			liveSessionLinks: main.locator('a[href*="view=session"]'),
			openMatchLink: page.getByRole("link", { name: "Open match" }),
			anotherTabCapturingError: main.getByText(
				"The scanner is already capturing in another tab",
			),
			noCaptureSourceError: main.getByText(
				"No capture card or OBS Virtual Camera found",
			),
			captureError: main.getByTestId("live-capture-error"),
			fileInput: page.getByLabel(/Drop a video or screenshot here/),
			noSessionsText: main.getByText(/^Your sessions show up here/),
			deleteButton: main.getByRole("button", { name: "Delete", exact: true }),
			confirmDeleteButton: page.getByTestId("confirm-button"),
			csvButton: main.getByRole("button", { name: "CSV" }),
			addToVodsButton: main.getByRole("link", { name: "Add to VoDs" }),
			addToVodsLoggedOutButton: main.getByRole("button", {
				name: "Add to VoDs",
			}),
			showDetailsButton: main.getByRole("button", { name: "Show details" }),
			gameDataButton: main.getByRole("button", { name: "Game data" }),
			notFound: main.getByText("This VoD is no longer saved."),
			openInCoachModeLink: main.getByRole("link", {
				name: "Open in coach mode",
			}),
		};
	}

	/** The scanner with matching on the CPU, so a run never depends on the machine having a GPU. */
	async goto() {
		await this.page.addInitScript(
			([key]) => localStorage.setItem(key, JSON.stringify({ webgpu: false })),
			[SETTINGS_STORAGE_KEY],
		);
		await navigate({ page: this.page, url: SCANNER_PAGE });
	}

	/** A scanned file's matches, read from what an earlier scan saved in the browser. */
	async gotoVod(name: string) {
		await navigate({
			page: this.page,
			url: scannerSearchParams.href(SCANNER_PAGE, { view: "vod", name }),
		});
	}

	async reload() {
		await this.page.reload();
		await expectIsHydrated(this.page);
	}

	async chooseFile(filePath: string) {
		await this.locators.fileInput.setInputFiles(filePath);
	}

	/** Scans a video and waits until the scan finishes, which is when Delete appears. */
	async scanFile(filePath: string) {
		await this.chooseFile(filePath);
		await expect(this.locators.deleteButton).toBeVisible({
			timeout: SCAN_TIMEOUT,
		});
	}

	/**
	 * Starts the live capture and waits until it runs. When the page refuses to start it, fails
	 * right away with the reason the page gives instead of waiting out the timeout.
	 */
	async startCapture() {
		await this.locators.startCaptureButton.click();
		await expect(
			this.locators.stopButton.or(this.locators.captureError),
		).toBeVisible({ timeout: SCAN_TIMEOUT });

		if (await this.locators.captureError.isVisible()) {
			throw new Error(
				`Live capture did not start: ${await this.locators.captureError.innerText()}`,
			);
		}
	}

	/** A saved session or VoD in the landing's Sessions list. */
	sessionLink(name: string) {
		return this.page.getByRole("link", { name: new RegExp(name) });
	}

	/** The upload status button of a match card, named after its state (e.g. "Uploaded to sendou.ink"). */
	uploadStatusButton(state: string) {
		return this.locators.main.getByRole("button", { name: state });
	}

	async deleteScan() {
		await this.locators.deleteButton.click();
		await this.locators.confirmDeleteButton.click();
	}

	/** The files of a game's "Game data" zip by path. The match card's details must be open. */
	async gameDataFiles() {
		const downloadPromise = this.page.waitForEvent("download");
		await this.locators.gameDataButton.click();
		const download = await downloadPromise;

		return unzipSync(await fs.readFile(await download.path()));
	}

	/** The "Matches" CSV export as one record per row, keyed by the header row. */
	async matchesCsvRows() {
		await this.locators.csvButton.click();
		const downloadPromise = this.page.waitForEvent("download");
		await this.page.getByRole("menuitem", { name: "Matches" }).click();
		const download = await downloadPromise;

		const [header, ...rows] = (
			await fs.readFile(await download.path(), "utf-8")
		)
			.trim()
			.split(/\r?\n/)
			.map((line) => line.split(","));

		return rows.map((row) =>
			Object.fromEntries(header.map((key, i) => [key, row[i]])),
		);
	}
}
