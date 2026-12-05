import type { Page } from "@playwright/test";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import {
	expect,
	expectIsHydrated,
	modalClickConfirmButton,
	navigate,
	submit,
	waitForPOSTResponse,
} from "../../helpers/playwright";
import { TournamentMatchPage } from "./tournament-match-page";
import { TournamentNav } from "./tournament-nav";

export class TournamentBracketsPage {
	private readonly page: Page;
	readonly nav;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.nav = new TournamentNav(page);
		this.locators = {
			bracketsViewer: page.getByTestId("brackets-viewer"),
			showResultsButton: page.getByRole("button", { name: "Show results" }),
			hideResultsButton: page.getByRole("button", { name: "Hide results" }),
			censoredTeamNames: page.getByText("???"),
			matches: page.locator("[data-match-id]"),
			rrStandingsTables: page.getByTestId("rr-standings-table"),
			bracketTabs: page.getByRole("tab"),
			liveBadges: page.getByTestId("brackets-viewer").getByText("LIVE"),
			castBadges: page.getByTestId("brackets-viewer").getByText("CAST"),
			streamPopover: page.getByTestId("stream-popover"),
			streamPopoverStreams: page.getByTestId("tournament-stream"),
			finalizeTournamentButton: page.getByTestId("finalize-tournament-button"),
			finalizeBracketButton: page.getByTestId("finalize-bracket-button"),
			teamsStatusButton: page.getByTestId("bracket-teams-status"),
			teamsPendingFromSourcesText: page.getByText(
				"Teams pending from the source brackets",
			),
			startRoundButton: page.getByTestId("start-round-button"),
			byeTeam: page.getByTestId("bye-team"),
			prepareMapsButton: page.getByTestId("prepare-maps-button"),
			preparedMapsCheckIcon: page.getByTestId("prepared-maps-check-icon"),
		};
	}

	async goto(tournamentId: number, bracketIdx?: number) {
		await navigate({
			page: this.page,
			url: tournamentBracketsPage({ tournamentId, bracketIdx }),
		});
	}

	/** Opens the organizer's chip of how many teams are in the unstarted bracket and when it can be started. */
	async openTeamsStatus() {
		await this.locators.teamsStatusButton.click();
	}

	async closeTeamsStatus() {
		await this.page.keyboard.press("Escape");
	}

	async reload() {
		await this.page.reload();
		await expectIsHydrated(this.page);
	}

	teamName(name: string) {
		return this.page.getByText(name);
	}

	/** A team's name in the bracket, "Team 1" not matching "Team 10". */
	bracketTeamName(name: string) {
		return this.locators.bracketsViewer.getByText(name, { exact: true });
	}

	/** The tab labels drop the "bracket" suffix of the bracket's name. */
	bracketTab(name: string) {
		return this.page.getByRole("tab", { name });
	}

	/** Switching loads the bracket, the previous one staying up (and its buttons pressable) until it has. */
	async selectBracket(name: string) {
		const tab = this.bracketTab(name);
		await tab.click();
		await expect(tab).toHaveAttribute("aria-selected", "true");
	}

	roundLabel(roundNumber: number) {
		return this.page.getByText(`Round ${roundNumber}`, { exact: true });
	}

	/** A round column's header by its name, e.g. "Grand Finals". */
	roundHeader(name: string) {
		return this.locators.bracketsViewer.getByText(name, { exact: true });
	}

	match(matchId: number) {
		return this.page.locator(`[data-match-id="${matchId}"]`);
	}

	/** The station chip of a LAN match card, shown in place of its timer. */
	matchStation(matchId: number) {
		return this.page
			.getByTestId("match-wrapper")
			.filter({ has: this.match(matchId) })
			.getByTestId("bracket-match-station");
	}

	/**
	 * Scrolls the match close to the top left of the bracket's own scroll container, or of the page below the header
	 * when the bracket has none: a spot no automatic scroll lands on.
	 */
	async scrollMatchNearTopLeft(matchId: number) {
		await this.match(matchId).evaluate((element) => {
			const rect = element.getBoundingClientRect();
			const scroller = element.closest("[data-bracket-scroller]");
			if (!scroller) {
				window.scrollTo(0, rect.top + window.scrollY - 150);
				return;
			}

			const scrollerRect = scroller.getBoundingClientRect();
			scroller.scrollTop += rect.top - scrollerRect.top - 50;
			scroller.scrollLeft += rect.left - scrollerRect.left - 50;
		});
	}

	/** Scrolls the page and the bracket's own scroll container back to their start. */
	async scrollToStart() {
		await this.page.evaluate(() => {
			window.scrollTo(0, 0);
			document.querySelector("[data-bracket-scroller]")?.scrollTo(0, 0);
		});
	}

	/** Where the match is on the screen. */
	matchViewportPosition(matchId: number) {
		return this.match(matchId).evaluate((element) => {
			const { top, left } = element.getBoundingClientRect();
			return { top, left };
		});
	}

	/** Id of the match rendered last, i.e. furthest from the top left. */
	async lastMatchId() {
		return Number(
			await this.locators.matches.last().getAttribute("data-match-id"),
		);
	}

	/** Both sides' scores of the match, top to bottom. */
	matchScores(matchId: number) {
		return this.match(matchId).getByTestId("match-score");
	}

	/** The match's countdown timer, a sibling of the match link. */
	matchTimer(matchId: number) {
		return this.match(matchId).locator("..").getByTestId("bracket-match-timer");
	}

	/** Team names of the first round in bracket order, two slots per match, both slots of a BYE
	 * reading as "". `teamCount` excludes byes. A first round of mostly byes is compacted away by
	 * the UI, in which case the compacted column is returned instead. */
	async firstRoundTeamNames(teamCount: number): Promise<string[]> {
		const firstRound = this.locators.bracketsViewer
			.locator("[data-round-id]")
			.first();
		await expect(firstRound.getByTestId("match-team-name")).toHaveCount(
			teamCount,
		);

		// a BYE renders no match rows at all, so its two slots are filled in here to
		// keep the returned names aligned with the bracket's slots
		return firstRound
			.locator('[data-testid="match-bye"], [data-testid="match-team-name"]')
			.evaluateAll((elements) =>
				elements.flatMap((element) =>
					element.dataset.testid === "match-bye"
						? ["", ""]
						: [element.textContent ?? ""],
				),
			);
	}

	/** Team names of every group's standings table, in placement order per group. */
	async groupStandingsTeamNames(groupCount: number): Promise<string[][]> {
		await expect(this.locators.rrStandingsTables).toHaveCount(groupCount);
		const result: string[][] = [];
		for (const table of await this.locators.rrStandingsTables.all()) {
			result.push(await table.locator("td:first-child a").allTextContents());
		}
		return result;
	}

	participantInRound(roundId: number, tournamentTeamId: number) {
		return this.page.locator(
			`[data-round-id="${roundId}"] [data-participant-id="${tournamentTeamId}"]`,
		);
	}

	/** Starts the bracket, going through the map list dialog with its defaults. */
	async finalize() {
		await this.page.getByTestId("finalize-bracket-button").click();
		await submit(this.page, "confirm-finalize-bracket-button");
	}

	/** Opens the map list dialog of the finalize bracket button, for starting the
	 * bracket with non-default options. */
	async openFinalizeDialog() {
		await this.page.getByTestId("finalize-bracket-button").click();
		return new BracketMapListDialog(this.page);
	}

	/** The same map list dialog, opened for preparing maps ahead of the start. */
	async openPrepareMapsDialog() {
		await this.locators.prepareMapsButton.click();
		return new BracketMapListDialog(this.page);
	}

	async openFinalizeTournamentDialog() {
		await this.locators.finalizeTournamentButton.click();
		return new FinalizeTournamentDialog(this.page);
	}

	async openMatch(matchId: number) {
		await expect(async () => {
			await this.match(matchId).click();
			await expect(
				this.page.getByTestId("back-to-bracket-button"),
			).toBeVisible();
		}).toPass();
		// a click that beat hydration loads the match page as a new document
		await expectIsHydrated(this.page);
		return new TournamentMatchPage(this.page);
	}

	/** Checks the own team in to a bracket that requires a check-in. */
	checkInBracket() {
		return submit(this.page, "check-in-bracket-button");
	}

	groupButton(letter: string) {
		return this.page.getByTestId(`group-${letter}-button`);
	}

	/** Label next to a match telling where its winner or loser goes, e.g. "Top Cut [W]". */
	exitLabel(text: string) {
		return this.locators.bracketsViewer
			.getByTestId("match-exits")
			.getByText(text, { exact: true })
			.first();
	}

	/** Waits for the group's matches to be shown: until then the previous group's stay on screen. */
	async openGroup(letter: string) {
		const button = this.groupButton(letter);
		await button.click();
		await expect(button).toHaveAttribute("aria-pressed", "true");
	}

	startRound() {
		return submit(this.page, "start-round-button");
	}

	async resetRound() {
		await this.page.getByTestId("reset-round-button").click();
		await modalClickConfirmButton(this.page);
	}
}

/** The map list dialog used both for starting a bracket and preparing its maps. */
class BracketMapListDialog {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			pickBanSelect: page.getByLabel("Pick/ban"),
			countTypeSelect: page.getByLabel("Count type", { exact: true }),
			expectedTeamsSelect: page.getByLabel("Expected teams"),
			increaseMapCountButtons: page.getByTestId("increase-map-count-button"),
			unlinkFinalsButton: page.getByTestId(
				"unlink-finals-3rd-place-match-button",
			),
			linkFinalsButton: page.getByTestId("link-finals-3rd-place-match-button"),
			beforeSetText: page.getByText("Before set"),
			preparedByText: page.getByText(/^Prepared by/),
			pickBanToggles: page.getByTitle("Toggle counterpick/ban"),
			setRoundsIndividuallySwitch: page.getByTestId(
				"set-rounds-individually-switch",
			),
			setRoundsIndividuallyInput: page.getByRole("switch", {
				name: "Set rounds individually",
			}),
			roundMapCounts: page.getByTestId("round-map-count"),
		};
	}

	async setPickBan(value: string) {
		await this.locators.pickBanSelect.selectOption(value);
	}

	/** Turns pick/ban on. Round robin and swiss share one setting across every
	 * round, so any round's toggle switches the whole bracket. */
	async togglePickBan() {
		await this.locators.pickBanToggles.first().click();
	}

	/** Swiss: switches between every round sharing one count and pick/ban and each round having its own. */
	async toggleRoundsIndividually() {
		await this.locators.setRoundsIndividuallySwitch.click();
	}

	async setCountType(value: string) {
		await this.locators.countTypeSelect.selectOption(value);
	}

	async setExpectedTeams(count: number) {
		await this.locators.expectedTeamsSelect.selectOption(String(count));
	}

	async increaseMapCount(position: "first" | "last") {
		await this.locators.increaseMapCountButtons[position]().click();
	}

	async unlinkFinalsThirdPlaceMatch() {
		await this.locators.unlinkFinalsButton.click();
	}

	confirm() {
		return submit(this.page, "confirm-finalize-bracket-button");
	}

	/** Starts the bracket with a CUSTOM pick/ban flow, written straight into the form's maps
	 * input as the flow builder UI has no e2e-friendly handles. */
	confirmWithCustomFlow(customFlow: unknown) {
		return waitForPOSTResponse(this.page, async () => {
			await this.page.evaluate((cfStr) => {
				const input = document.querySelector(
					'input[name="maps"]',
				) as HTMLInputElement;
				const maps = JSON.parse(input.value);
				const cf = JSON.parse(cfStr);
				for (const m of maps) {
					if (m.pickBan === "CUSTOM") {
						m.customFlow = cf;
					}
				}
				input.value = JSON.stringify(maps);

				const form = input.closest("form")!;
				const btn = document.createElement("button");
				btn.type = "submit";
				btn.name = "_action";
				btn.value = "START_BRACKET";
				btn.style.display = "none";
				form.appendChild(btn);
				btn.click();
			}, JSON.stringify(customFlow));
		});
	}
}

/** The dialog behind the finalize tournament button: badge assignment and confirm. */
class FinalizeTournamentDialog {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			assignBadgesLaterSwitch: page.getByTestId("assign-badges-later-switch"),
		};
	}

	/** Heading of a 1st place team's trophy receiver picker, shown when there are co-winners. */
	trophyTeamHeading(teamName: string) {
		return this.page.getByRole("heading", { name: teamName });
	}

	async selectBadgeReceiver(nth: number, tournamentTeamId: number) {
		await this.page
			.getByLabel("Receiving team")
			.nth(nth)
			.selectOption(String(tournamentTeamId));
	}

	async assignBadgesLater() {
		await this.locators.assignBadgesLaterSwitch.click();
	}

	confirm() {
		return modalClickConfirmButton(this.page);
	}
}
