import type { Page } from "@playwright/test";
import { PLANNER_PERSISTENCE_KEY } from "~/features/map-planner/plans-constants";
import { PLANNER_URL } from "~/utils/urls";
import {
	dragAndDrop,
	expect,
	expectIsHydrated,
	navigate,
} from "../../helpers/playwright";

const TLDRAW_DB_NAME = `TLDRAW_DOCUMENT_v2${PLANNER_PERSISTENCE_KEY}`;
const TLDRAW_RECORDS_STORE = "records";

export class MapPlannerPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			canvas: page.locator(".tl-canvas"),
			imageShapes: page.locator(".tl-shape[data-shape-type='image']"),
			stageSelect: page.getByLabel("Select stage"),
			setBackgroundButton: page.getByRole("button", {
				name: "Set background",
			}),
			planFileMenuButton: page.getByRole("button", {
				name: "Download or open plan",
			}),
			openFileErrorToast: page.getByText("Couldn't open the plan file"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: PLANNER_URL });
		await expect(this.locators.canvas).toBeVisible();
	}

	async setBackground(stageName: string) {
		await this.locators.stageSelect.selectOption({ label: stageName });
		await this.locators.setBackgroundButton.click();
	}

	/** Reloads once the plan reached IndexedDB, tldraw throttling its writes. */
	async reloadWithPersistedPlan(expectedImageShapeCount: number) {
		await expect
			.poll(
				() =>
					this.page.evaluate(
						({ dbName, storeName }) =>
							new Promise<number>((resolve) => {
								const openRequest = indexedDB.open(dbName);
								openRequest.onerror = () => resolve(0);
								openRequest.onsuccess = () => {
									const db = openRequest.result;
									if (!db.objectStoreNames.contains(storeName)) {
										db.close();
										resolve(0);
										return;
									}

									const getAllRequest = db
										.transaction(storeName)
										.objectStore(storeName)
										.getAll();
									getAllRequest.onerror = () => {
										db.close();
										resolve(0);
									};
									getAllRequest.onsuccess = () => {
										db.close();
										resolve(
											(
												getAllRequest.result as {
													typeName?: string;
													type?: string;
												}[]
											).filter(
												(record) =>
													record.typeName === "shape" &&
													record.type === "image",
											).length,
										);
									};
								};
							}),
						{ dbName: TLDRAW_DB_NAME, storeName: TLDRAW_RECORDS_STORE },
					),
				{ timeout: 15_000 },
			)
			.toBe(expectedImageShapeCount);

		await this.page.reload();
		await expectIsHydrated(this.page);
		await expect(this.locators.canvas).toBeVisible();
	}

	async downloadPlanFile() {
		await this.locators.planFileMenuButton.click();
		const downloadPromise = this.page.waitForEvent("download");
		await this.page
			.getByRole("menuitem", { name: "Download plan file" })
			.click();
		return downloadPromise;
	}

	async openPlanFile(
		file: string | { name: string; mimeType: string; buffer: Buffer },
	) {
		await this.locators.planFileMenuButton.click();
		const fileChooserPromise = this.page.waitForEvent("filechooser");
		await this.page.getByRole("menuitem", { name: "Open plan file" }).click();
		const fileChooser = await fileChooserPromise;
		await fileChooser.setFiles(file);
	}

	async openWeaponCategory(categoryName: string) {
		await this.page.getByText(categoryName, { exact: true }).click();
	}

	/** Drags a weapon of the open category onto the canvas, a little off its center. */
	async dragWeaponToCanvas(weaponName: string) {
		await dragAndDrop(this.page, {
			from: this.page.getByRole("button", { name: weaponName, exact: true }),
			to: this.locators.canvas,
			at: (box) => ({ x: box.width * 0.6, y: box.height * 0.6 }),
		});
	}
}
