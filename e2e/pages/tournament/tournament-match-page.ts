import type { Page } from "@playwright/test";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { tournamentMatchPage } from "~/utils/urls";
import {
	expect,
	fillDateTimeField,
	navigate,
	submit,
	waitForPOSTResponse,
} from "../../helpers/playwright";
import { MatchActionTab } from "../match/match-action-tab";
import { UserCard } from "../user/user-card";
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

/**
 * `/to/:id/matches/:mid`. The match page splits its UI into tabs (rosters/action/admin/etc.), switched
 * between with `openTab`. Every tab's panel stays mounted, so an element of a tab that is not open is
 * still in the DOM: assert on what the open tab shows before asserting something absent from it.
 */
export class TournamentMatchPage {
	private readonly page: Page;
	readonly nav;
	readonly actionTab;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.nav = new TournamentNav(page);
		this.actionTab = new MatchActionTab(page);
		this.locators = {
			roomPass: page.getByTestId("room-pass"),
			backToBracketButton: page.getByTestId("back-to-bracket-button"),
			activeRosterNeededText: page.getByTestId("active-roster-needed-text"),
			reopenMatchButton: page.getByTestId("reopen-match-button"),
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
			releaseMatchButton: page.getByTestId("release-match-button"),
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
			undoWeaponButton: page.getByRole("button", { name: "Undo weapon" }),
			pickBanButtons: page.getByTestId("pick-ban-button"),
			// league scheduling
			unscheduledBanner: page.getByTestId("league-unscheduled-banner"),
			scheduleTab: page.getByTestId("schedule-tab"),
			agreedTime: page.getByTestId("agreed-time"),
			ownCandidateTimes: page
				.getByTestId("own-candidates")
				.getByTestId("candidate-time"),
			opponentCandidateTimes: page
				.getByTestId("opponent-candidates")
				.getByTestId("candidate-time"),
			leagueNotOpenBanner: page.getByTestId("league-not-open-banner"),
			candidateTimes: page.getByTestId("candidate-time"),
			pickCandidateButtons: page.getByTestId("pick-candidate-button"),
			proposeTimesButton: page.getByTestId("propose-times-button"),
			setByOrganizerText: page.getByText("Set by the organizer"),
			requestToButton: page.getByTestId("request-to-button"),
			/** The open TO request on the admin tab. */
			toRequest: page.getByTestId("to-request"),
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

	/** Turns down the other team's request to move the agreed time. */
	rejectReschedule() {
		return submit(this.page, "reject-reschedule-button");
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

	tab(tab: Tab) {
		return this.page.getByRole("tab", { name: TAB_LABELS[tab] });
	}

	/** Opens a tab and waits for it to be the selected one. */
	async openTab(tab: Tab) {
		await this.tab(tab).click();
		await expect(this.tab(tab)).toHaveAttribute("aria-selected", "true");
	}

	score(score: [number, number]) {
		return this.page.getByText(score.join("-")).first();
	}

	winnerRadio(side: Side) {
		return this.page.getByTestId(`winner-radio-${side}`);
	}

	/** The map shown in the match banner, the one played or the one stepped to. */
	bannerMap(mode: ModeShort, stageId: StageId) {
		return this.page.getByTestId(`banner-map-${mode}-${stageId}`);
	}

	/** Where the match's station is, in the popover its station chip opens. */
	stationLocationNote(note: string) {
		return this.page.getByText(note);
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
			if (setEnds && i === mapsToReport - 1) {
				await this.actionTab.reportSetEndingMap(winner);
			} else {
				await this.actionTab.reportMapWinner(winner);
			}
		}
	}

	/** Selects a pick/ban option and submits it. */
	async pickBan(option: "first" | "last" = "first") {
		const choice = this.locators.pickBanButtons[option]();
		await choice.click();
		await submit(this.page, "pick-ban-submit-button");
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

	/** Opens the weapon reporter, which the viewer's preference may have open already. */
	expandWeaponReporter() {
		return this.actionTab.expandWeaponReporter();
	}

	/** Reports the weapon the viewer played on the earliest map they have none reported for. */
	reportWeapon(name: string) {
		return this.actionTab.reportWeapon(name);
	}

	saveActiveRoster(side: RosterSide) {
		return submit(this.page, `save-active-roster-button-${side}`);
	}

	editActiveRosterButton(side: RosterSide) {
		return this.page.getByTestId(`edit-active-roster-button-${side}`);
	}

	/**
	 * Picks the team's active roster for the first time, from the rosters tab: until one is set the
	 * team's members render as checkboxes, none of them checked.
	 */
	async setActiveRoster(side: RosterSide, memberIndexes: number[]) {
		await expect(this.editActiveRosterButton(side)).toHaveCount(0);
		await this.checkExactly(side, memberIndexes);
		await this.saveActiveRoster(side);
	}

	/** Changes an active roster set earlier to exactly the members at `memberIndexes`. */
	async editActiveRoster(side: RosterSide, memberIndexes: number[]) {
		await this.editActiveRosterButton(side).click();
		await this.checkExactly(side, memberIndexes);
		await this.saveActiveRoster(side);
	}

	private async checkExactly(side: RosterSide, memberIndexes: number[]) {
		const checkboxes = this.page.locator(
			`[data-testid^="player-checkbox-${side}-"]`,
		);
		// the members' checkboxes all render in the one commit that opens the editing mode
		await expect(checkboxes.first()).toBeVisible();
		for (const [i, checkbox] of (await checkboxes.all()).entries()) {
			await checkbox.setChecked(memberIndexes.includes(i));
		}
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

	/** Opens a player's card from the rosters tab. */
	openUserCard(username: string) {
		return UserCard.open(
			this.page,
			this.page
				.getByRole("tabpanel", { name: TAB_LABELS.rosters })
				.getByRole("button", { name: username }),
		);
	}

	/** Adds the match to the stream queue of a Twitch channel via the admin tab. */
	addToStreamQueue(twitchAccount: string) {
		return submit(this.page, `add-to-queue-${twitchAccount}-button`);
	}

	/** Takes the match out of its stream queue (and off stream) via the admin tab. */
	removeFromStreamQueue() {
		return submit(this.page, "remove-from-queue-button");
	}

	/** As a member of either team, asks the organizers to come look at the match. */
	requestTo() {
		return waitForPOSTResponse(this.page, () =>
			this.locators.requestToButton.click(),
		);
	}

	/** As an organizer, takes the match's open TO request from the admin tab ("I'm on it"). */
	takeToRequest() {
		return submit(this.page, "clear-to-request-button");
	}

	/** Lets the teams of the held match play it via the admin tab. */
	releaseMatch() {
		return submit(this.page, "release-match-button");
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
}
