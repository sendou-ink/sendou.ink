import type { Page } from "@playwright/test";
import { tournamentMatchPage } from "~/utils/urls";
import {
	expect,
	fillDateTimeField,
	navigate,
	selectWeapon,
	submit,
	waitForPOSTResponse,
} from "../../helpers/playwright";
import { TournamentBracketsPage } from "./tournament-brackets-page";
import { TournamentNav } from "./tournament-nav";

type Side = 1 | 2;
type RosterSide = "alpha" | "bravo";
type Tab = "action" | "admin" | "result" | "rosters" | "schedule";

const TAB_LABELS: Record<Tab, string> = {
	action: "Action",
	admin: "Admin",
	result: "Result",
	rosters: "Rosters",
	schedule: "Schedule",
};

/** `/to/:id/matches/:mid`. The match page splits its UI into URL-driven tabs
 * (rosters/action/admin/etc.) — `openTab` handles the navigation between them. */
export class TournamentMatchPage {
	private readonly page: Page;
	readonly nav;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.nav = new TournamentNav(page);
		this.locators = {
			roomPass: page.getByTestId("room-pass"),
			backToBracketButton: page.getByTestId("back-to-bracket-button"),
			activeRosterNeededText: page.getByTestId("active-roster-needed-text"),
			reopenMatchButton: page.getByTestId("reopen-match-button"),
			adminTab: page.getByRole("tab", { name: TAB_LABELS.admin }),
			stageBanner: page.getByTestId("stage-banner"),
			finalBanner: page.getByTestId("match-final"),
			matchTimer: page.getByTestId("match-timer"),
			station: page.getByTestId("match-station"),
			eta: page.getByTestId("match-eta"),
			previousMapButton: page.getByTestId("banner-previous-map"),
			nextMapButton: page.getByTestId("banner-next-map"),
			mapPreviewLabel: page.getByTestId("banner-map-preview"),
			previewedMode: page.locator("[data-previewed]"),
			screenBanned: page.getByTestId("screen-banned"),
			screenAllowed: page.getByTestId("screen-allowed"),
			unlockButton: page.getByRole("button", { name: "Unlock" }),
			poolLabel: page.getByText("Pool", { exact: true }),
			koCheckbox: page.getByLabel("KO"),
			koResultText: page.getByText(/\(KO\)/).first(),
			selectWinnerText: page.getByText("Select the winner"),
			counterpickText: page.getByText("Counterpick", { exact: true }),
			banAMapText: page.getByText(/Ban a map/),
			lastBanText: page.getByText(/Ban a map \(2\/2\)/),
			pickAMapText: page.getByText(/Pick a map/),
			// counterpick options are grouped by mode, one group per mode still available
			pickBanModeGroups: page.getByTestId("pick-ban-mode-group"),
			actionPanel: page.getByRole("tabpanel", { name: TAB_LABELS.action }),
			rostersPanel: page.getByRole("tabpanel", { name: TAB_LABELS.rosters }),
			reportWeaponsButton: page.getByTestId("expand-secondary-action-button"),
			// the weapon reporter's own submit, which has no test id of its own
			submitWeaponButton: page
				.getByRole("button", { name: "Submit", exact: true })
				.last(),
			undoWeaponButton: page.getByRole("button", { name: "Undo weapon" }),
			// league scheduling
			unscheduledBanner: page.getByTestId("league-unscheduled-banner"),
			scheduleTab: page.getByTestId("schedule-tab"),
			agreedTime: page.getByTestId("agreed-time"),
			ownCandidates: page.getByTestId("own-candidates"),
			opponentCandidates: page.getByTestId("opponent-candidates"),
			candidateTimes: page.getByTestId("candidate-time"),
			pickCandidateButtons: page.getByTestId("pick-candidate-button"),
			rejectRescheduleButton: page.getByTestId("reject-reschedule-button"),
			proposeTimesButton: page.getByTestId("propose-times-button"),
			organizerSetTimeButton: page.getByTestId("organizer-set-time-button"),
			setByOrganizerText: page.getByText("Set by the organizer"),
		};
	}

	/** Puts one candidate time on the set's board from the schedule tab's form. */
	async proposeTime(date: Date) {
		await expect(this.locators.scheduleTab).toBeVisible();
		await fillDateTimeField({
			scope: this.locators.scheduleTab,
			label: "Time",
			date,
		});
		await submit(this.page, "propose-times-button");
	}

	/** Picks the `nth` candidate of the other team. */
	async pickCandidate(nth = 0) {
		await this.locators.pickCandidateButtons.nth(nth).click();
		await submit(this.page, "confirm-button");
	}

	/** The organizer's final say on the set's time, from the admin tab. */
	async organizerSetTime(date: Date) {
		await fillDateTimeField({
			scope: this.page.getByRole("tabpanel", { name: TAB_LABELS.admin }),
			label: "Set time",
			date,
		});
		await submit(this.page, "organizer-set-time-button");
	}

	async goto({
		tournamentId,
		matchId,
	}: {
		tournamentId: number;
		matchId: number;
	}) {
		await navigate({
			page: this.page,
			url: tournamentMatchPage({ tournamentId, matchId }),
		});
	}

	async openTab(tab: Tab) {
		// with more members than the minimum, the action tab is hidden until each
		// team's active roster is locked in via the rosters tab
		if (tab === "action") {
			await this.ensureActiveRostersSet();
		}
		await this.page.getByRole("tab", { name: TAB_LABELS[tab] }).click();
	}

	score(score: [number, number]) {
		return this.page.getByText(score.join("-")).first();
	}

	winnerRadio(side: Side) {
		return this.page.getByTestId(`winner-radio-${side}`);
	}

	modeProgress(mode: string) {
		return this.page.getByTestId(`mode-progress-${mode}`);
	}

	mapCountText(count: number) {
		return this.page.getByText(`×${count}`);
	}

	playAllText(count: number) {
		return this.page.getByText(`Play all ${count}`);
	}

	/**
	 * Sweeps `mapsToReport` maps in a row, all won by `winner`. By default the last map
	 * ends the set and goes through its confirmation screen; pass `setEnds: false` for a partial set.
	 */
	async reportResult({
		mapsToReport,
		winner = 1,
		setEnds = true,
	}: {
		mapsToReport: number;
		winner?: Side;
		setEnds?: boolean;
	}) {
		for (let i = 0; i < mapsToReport; i++) {
			const isFinal = setEnds && i === mapsToReport - 1;
			// the loader revalidation swapping in the next map runs after the POST, so a
			// previous winner can still be selected; clicking the about-to-unmount label
			// loses the selection on remount
			await expect(
				this.page.locator(
					'[data-testid^="winner-radio-"][data-selected="true"]',
				),
			).toHaveCount(0);
			await this.winnerRadio(winner).click();
			if (isFinal) {
				await this.page.getByTestId("report-score-button").click();
				await submit(this.page, "confirm-set-end-button");
			} else {
				await submit(this.page, "report-score-button");
			}
		}
	}

	/** `reportResult` with the winner given by team name, for match ups the app generated (swiss). */
	async reportResultForTeam({
		teamName,
		mapsToReport,
	}: {
		teamName: string;
		mapsToReport: number;
	}) {
		await expect(this.winnerRadio(1)).toBeVisible();
		const sideOneIsTeam =
			(await this.winnerRadio(1).getByText(teamName, { exact: true }).count()) >
			0;

		return this.reportResult({ mapsToReport, winner: sideOneIsTeam ? 1 : 2 });
	}

	/**
	 * Selects a pick/ban option and submits it. Both are retried as one unit: a re-render
	 * mid-click can swallow the submit press (see waitForPOSTResponse) and, on remount, the selection.
	 */
	pickBan(option: "first" | "last" = "first") {
		return waitForPOSTResponse(this.page, async () => {
			await this.page.getByTestId("pick-ban-button")[option]().click();
			await this.page.getByTestId("pick-ban-submit-button").click();
		});
	}

	undoLastReport() {
		return waitForPOSTResponse(this.page, async () => {
			await this.page.getByTestId("undo-score-button").click();
		});
	}

	/** The weapon reporter's input for the `mapNumber`th map of the set (1-indexed). */
	weaponPrompt(mapNumber: number) {
		return this.page.getByText(`Your weapon #${mapNumber}`);
	}

	/** Expands the weapon reporter unless the viewer's preference already has it open. Expanding
	 * persists that preference via a POST, awaited so the action tab's remount on the next score
	 * change doesn't read a stale preference and collapse it again. */
	async expandWeaponReporter() {
		await expect(this.locators.actionPanel).toBeVisible();
		if (await this.locators.reportWeaponsButton.isVisible()) {
			await waitForPOSTResponse(this.page, async () => {
				await this.locators.reportWeaponsButton.click();
			});
		}
	}

	async reportWeapon(name: string) {
		await this.expandWeaponReporter();
		await selectWeapon({ page: this.page, name });
		await waitForPOSTResponse(this.page, async () => {
			await this.locators.submitWeaponButton.click();
		});
	}

	playerCheckbox(side: RosterSide, nth: number) {
		return this.page.getByTestId(`player-checkbox-${side}-${nth}`);
	}

	saveActiveRoster(side: RosterSide) {
		return submit(this.page, `save-active-roster-button-${side}`);
	}

	editActiveRosterButton(side: RosterSide) {
		return this.page.getByTestId(`edit-active-roster-button-${side}`);
	}

	/** Puts exactly the members at `memberIndexes` on the team's active roster,
	 * from the rosters tab. Starts an edit first when a roster was already set. */
	async setActiveRoster(side: RosterSide, memberIndexes: number[]) {
		await expect(this.locators.rostersPanel).toBeVisible();

		const editButton = this.editActiveRosterButton(side);
		const checkboxes = this.page.locator(
			`[data-testid^="player-checkbox-${side}-"]`,
		);
		// A roster that was never set renders in editing mode already, one that was
		// has to be put back into it.
		await expect(editButton.or(checkboxes.first())).toBeVisible();
		if (await editButton.isVisible()) {
			await editButton.click();
			await expect(checkboxes.first()).toBeVisible();
		}

		const memberCount = await checkboxes.count();
		for (let i = 0; i < memberCount; i++) {
			const checkbox = this.playerCheckbox(side, i);
			if ((await checkbox.isChecked()) !== memberIndexes.includes(i)) {
				await checkbox.click();
			}
		}

		await this.saveActiveRoster(side);
	}

	reopen() {
		return submit(this.page, "reopen-match-button");
	}

	editResultButton(nth: number) {
		return this.page.getByTestId(`edit-result-${nth}-button`);
	}

	editResultPlayerCheckbox(side: RosterSide, nth: number) {
		return this.page.getByTestId(`edit-result-player-checkbox-${side}-${nth}`);
	}

	saveResult(nth: number) {
		return submit(this.page, `save-result-${nth}-button`);
	}

	/** Assigns a cast Twitch account to the match via the admin tab's chip radio,
	 * which auto-submits the cast channel on pick. */
	setCastedBy(twitchAccount: string) {
		return waitForPOSTResponse(this.page, async () => {
			await this.page.locator(`label[for$="-TWITCH:${twitchAccount}"]`).click();
		});
	}

	/** Picks "Not casted" in the admin tab's cast channel chip radio, which auto-submits. */
	setNotCasted() {
		return waitForPOSTResponse(this.page, async () => {
			await this.page
				.locator('label[for^="chip-radio-cast-channel-"][for$="-null"]')
				.click();
		});
	}

	/** Toggles the match's lock state via the admin tab's cast info form. */
	submitCastInfo() {
		return submit(this.page, "cast-info-submit-button");
	}

	async endSetWithRandomWinner() {
		await this.page.getByRole("button", { name: "End set" }).click();
		await this.page.getByRole("radio", { name: /Random/ }).check();
		await submit(this.page, "end-set-button");
	}

	async backToBracket() {
		await this.locators.backToBracketButton.click();
		await expect(this.page.getByTestId("brackets-viewer")).toBeVisible();
		return new TournamentBracketsPage(this.page);
	}

	/** Returns to the bracket with the browser's back button instead of the page's own link. */
	async browserBack() {
		await this.page.goBack();
		await expect(this.page.getByTestId("brackets-viewer")).toBeVisible();
		return new TournamentBracketsPage(this.page);
	}

	private async ensureActiveRostersSet() {
		const sides: RosterSide[] = ["alpha", "bravo"];

		if (
			(await this.page.getByRole("tab", { name: TAB_LABELS.action }).count()) >
			0
		) {
			return;
		}

		// editing inputs only render on the rosters tab
		await this.page.getByRole("tab", { name: TAB_LABELS.rosters }).click();
		await expect(this.locators.rostersPanel).toBeVisible();

		for (const side of sides) {
			const submitButton = this.page.getByTestId(
				`save-active-roster-button-${side}`,
			);
			if ((await submitButton.count()) === 0) continue;

			// default-editing renders every member unchecked
			for (let i = 0; i < 4; i++) {
				const checkbox = this.playerCheckbox(side, i);
				if (!(await checkbox.isChecked())) await checkbox.click();
			}
			await this.saveActiveRoster(side);
		}
	}
}
