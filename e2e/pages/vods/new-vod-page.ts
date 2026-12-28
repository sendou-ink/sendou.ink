import type { Page } from "@playwright/test";
import type { IngestVodPrefill } from "~/features/scanner-ingest/scanner-ingest-vod-schemas";
import { vodFormBaseSchema } from "~/features/vods/vods-schemas";
import { vodsNewSearchParams } from "~/features/vods/vods-search-params";
import { newVodPage } from "~/features/vods/vods-urls";
import {
	navigate,
	selectStage,
	selectUser,
	selectWeapon,
	submit,
} from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";
import { VodPage } from "./vod-page";

/** `/vods/new`, also reached with `?vod=` to edit an existing one. */
export class NewVodPage {
	private readonly page: Page;
	readonly form;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.form = createFormHelpers(page, vodFormBaseSchema);
		this.locators = {
			addMatchButton: this.page.getByRole("button", {
				name: "Add",
				exact: true,
			}),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: newVodPage() });
	}

	/** Opens the form as the scanner's "Add to VoDs" does, filled in with the matches it detected. */
	async gotoPrefilled(ingest: IngestVodPrefill) {
		await navigate({
			page: this.page,
			url: vodsNewSearchParams.href(newVodPage(), { ingest }),
		});
	}

	async selectPov(userName: string) {
		await selectUser({
			page: this.page,
			userName,
			labelName: "Player (PoV)",
		});
	}

	match(index: number) {
		return new VodMatchFields(this.page, index);
	}

	async addMatch() {
		await this.locators.addMatchButton.click();
	}

	async save() {
		await submit(this.page);
		return new VodPage(this.page);
	}
}

/** One "Game N" fieldset of the form. */
class VodMatchFields {
	private readonly page: Page;
	private readonly index: number;

	readonly locators;

	constructor(page: Page, index: number) {
		this.page = page;
		this.index = index;
		this.locators = {
			startsAt: page.getByLabel("Start timestamp").nth(index),
			stageSelect: page.getByTestId("stage-select").nth(index),
			weaponSelect: page.getByTestId(`match-${index}-weapon`),
		};
	}

	modeRadio(modeName: string) {
		return this.page.getByRole("radio", { name: modeName }).nth(this.index);
	}

	async setStartsAt(timestamp: string) {
		await this.page
			.getByLabel("Start timestamp")
			.nth(this.index)
			.fill(timestamp);
	}

	async selectMode(modeName: string) {
		await this.page
			.getByRole("radio", { name: modeName })
			.nth(this.index)
			.click();
	}

	async selectStage(stageName: string) {
		await selectStage({ page: this.page, name: stageName, nth: this.index });
	}

	async selectWeapon(weaponName: string) {
		await selectWeapon({
			page: this.page,
			name: weaponName,
			testId: `match-${this.index}-weapon`,
		});
	}

	/** The per-team weapon selects a cast has in place of a single point of view weapon. */
	async selectTeamWeapon(team: 1 | 2, weaponIndex: number, weaponName: string) {
		await selectWeapon({
			page: this.page,
			name: weaponName,
			testId: `match-${this.index}-team${team}-weapon-${weaponIndex}`,
		});
	}
}
