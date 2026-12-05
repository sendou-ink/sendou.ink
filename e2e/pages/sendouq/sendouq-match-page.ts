import type { Page } from "@playwright/test";
import { SENDOUQ_BEST_OF } from "~/features/sendouq/q-constants";
import type { ModeWithStage } from "~/modules/in-game-lists/types";
import { sendouQMatchPage } from "~/utils/urls";
import {
	expect,
	navigate,
	waitForPOSTResponse,
} from "../../helpers/playwright";
import { MatchActionTab } from "../match/match-action-tab";
import { UserCard } from "../user/user-card";

type Side = "ALPHA" | "BRAVO";

/** One team's account of the cancellation, as the cancel dialog collects it. */
type CancelReport = {
	reason: string;
	/** Id of the player to nominate as a cause. */
	nominateUserId?: number;
};
type Tab = "action" | "result" | "rosters";

const MAPS_TO_WIN = Math.ceil(SENDOUQ_BEST_OF / 2);

/** The loss confirm ignores taps for `CONFIRM_LOSS_MIN_GAP_MS` after arming. */
const LOSS_CONFIRM_MIN_GAP_MS = 400;

/** The group listed first on the action tab is alpha. */
const WINNER_OPTIONS = { ALPHA: 1, BRAVO: 2 } as const;

/** A SendouQ match: reporting and confirming its score, canceling it and queueing again after it. */
export class SendouQMatchPage {
	private readonly page: Page;
	readonly locators;
	/** Reporting the maps while the match is played, and the weapons played on them. */
	readonly actionTab;

	constructor(page: Page) {
		this.page = page;
		this.actionTab = new MatchActionTab(page);
		this.locators = {
			/** The set's score on the banner, e.g. "4-1". */
			score: page.getByTestId("match-score"),
			/** The banner marking the score as final: the match is locked, nothing about it can be reported anymore. */
			finalMark: page.getByTestId("match-final"),
			undoReportButton: page.getByRole("button", { name: "Undo report" }),
			confirmScoreButton: page.getByTestId("confirm-score-button"),
			disputeScoreButton: page.getByRole("button", { name: "Score is wrong" }),
			disputeSentText: page.getByText(
				"The other team was informed in the match chat.",
			),
			waitingForConfirmationText: page.getByText(
				"Waiting for the other team to confirm the result",
			),
			requestCancelButton: page.getByRole("button", { name: "Request cancel" }),
			cancelPendingText: page.getByText("Pending other team's confirmation"),
			cancelPrompt: page.getByText("Accept canceling the set?"),
			canceledText: page.getByText("Match canceled"),
			lookAgainButton: page.getByRole("button", {
				name: "Look again with same group",
			}),
			rejoinQueueButton: page.getByRole("button", { name: "Rejoin queue" }),
			backToQueueButton: page.getByRole("button", { name: "Back to queue" }),
			declinedText: page.getByText("You are not continuing with this group"),
			scoreboardDetailsButton: page.getByRole("button", { name: "Details" }),
			votedYes: page.getByLabel("voted yes"),
			votedNo: page.getByLabel("voted no"),
			pendingVotes: page.getByLabel("pending"),
		};
	}

	async goto(matchId: number, tab: Tab = "action") {
		await navigate({
			page: this.page,
			url: `${sendouQMatchPage(matchId)}?tab=${tab}`,
		});
	}

	/** Opens the match without waiting for the page to hydrate, for a test holding its scripts back. */
	async gotoWithoutHydrating(matchId: number) {
		await this.page.goto(sendouQMatchPage(matchId), {
			waitUntil: "domcontentloaded",
		});
	}

	/** The banner of the map being played, when it is one of `maps`. */
	currentMap(maps: ModeWithStage[]) {
		const alternatives = maps.map((map) => `${map.mode}-${map.stageId}`);
		return this.page.getByTestId(
			new RegExp(`^banner-map-(${alternatives.join("|")})$`),
		);
	}

	/** The badge of a mode played in the set, one per map unless every map shares the mode. */
	modeProgress(mode: ModeWithStage["mode"]) {
		return this.page.getByTestId(`mode-progress-${mode}`);
	}

	/** How many maps the one shown mode is played on, shown only when every map shares it. */
	mapCountText(count: number) {
		return this.page.getByText(`\u00d7${count}`);
	}

	/** A player's row in a map's scanned scoreboard, once its details are open. */
	scoreboardRow(playerName: string) {
		return this.page.getByRole("row").filter({
			has: this.page.getByRole("rowheader", { name: playerName, exact: true }),
		});
	}

	reportedWeaponImage(name: string) {
		return this.page.getByRole("img", { name }).first();
	}

	openUserCard(name: string | RegExp) {
		return UserCard.open(
			this.page,
			this.page.getByRole("button", { name }).first(),
		);
	}

	/** Reports the winner of every map of the set, `winner` winning all of them. */
	async reportSweep(winner: Side) {
		await this.actionTab.reportSweep(WINNER_OPTIONS[winner], MAPS_TO_WIN);
	}

	/** Reports the winner of the current map, one that doesn't decide the set. */
	async reportMapWinner(winner: Side) {
		await this.actionTab.reportMapWinner(WINNER_OPTIONS[winner]);
	}

	/** Reports the map that wins the set for `winner`, through its confirmation screen. */
	async reportSetEndingMap(winner: Side) {
		await this.actionTab.reportSetEndingMap(WINNER_OPTIONS[winner]);
	}

	/** Undoes the latest map report: while the match is played, or the deciding one while the other team hasn't confirmed it. */
	async undoReport() {
		await waitForPOSTResponse(this.page, async () => {
			await this.locators.undoReportButton.click();
		});
	}

	/** Reports the weapon the viewer played on the earliest map they have none reported for. */
	async reportWeapon(name: string) {
		await this.actionTab.reportWeapon(name);
	}

	/** Tells the team that reported the score that it is wrong, in the match chat. */
	async disputeScore() {
		await waitForPOSTResponse(this.page, async () => {
			await this.locators.disputeScoreButton.click();
		});
	}

	/** Confirms the score the other team reported, locking the match. A loss takes a second tap. */
	async confirmScore() {
		await expect(this.locators.confirmScoreButton).toBeEnabled({
			timeout: 10_000,
		});
		// only a loss needs a second tap; any other first tap already submits, so
		// the response wait has to be armed before it
		const isLoss = (
			await this.locators.confirmScoreButton.textContent()
		)?.includes("loss");

		if (isLoss) {
			await this.locators.confirmScoreButton.click();
			const armedLossButton = this.locators.confirmScoreButton.filter({
				hasText: "Tap again",
			});
			await expect(armedLossButton).toBeVisible();
			await waitOutLossConfirmMinGap(this.page);
			await waitForPOSTResponse(this.page, async () => {
				await armedLossButton.click();
			});
			return;
		}

		await waitForPOSTResponse(this.page, async () => {
			await this.locators.confirmScoreButton.click();
		});
	}

	async requestCancel(report: CancelReport) {
		await this.locators.requestCancelButton.click();
		await this.submitCancelDialog(report);
	}

	async refuseCancel() {
		await waitForPOSTResponse(this.page, async () => {
			await this.page.getByRole("button", { name: "Refuse" }).click();
		});
	}

	async acceptCancel(report: CancelReport) {
		await this.page.getByRole("button", { name: "Accept" }).click();
		await this.submitCancelDialog(report);
	}

	/** Nominates a player, the first listed one unless named, and submits the cancel dialog. */
	private async submitCancelDialog({ reason, nominateUserId }: CancelReport) {
		const dialog = this.page.getByRole("dialog");
		// each nomination checkbox carries its player's id as its value
		await (nominateUserId
			? dialog.locator(`input[type="checkbox"][value="${nominateUserId}"]`)
			: dialog.getByRole("checkbox").first()
		).check();
		await dialog.getByLabel("Reason").fill(reason);
		await waitForPOSTResponse(this.page, async () => {
			await dialog.getByTestId("cancel-match-submit").click();
		});
	}

	async voteYes() {
		await waitForPOSTResponse(this.page, async () => {
			await this.page.getByRole("button", { name: "Yes, continue" }).click();
		});
	}

	async voteNo() {
		await this.page.getByRole("button", { name: "No, I'm done" }).click();
		await this.confirmDialog();
	}

	async lookAgain() {
		await waitForPOSTResponse(this.page, async () => {
			await this.locators.lookAgainButton.click();
		});
	}

	async rejoinQueue() {
		await waitForPOSTResponse(this.page, async () => {
			await this.locators.rejoinQueueButton.click();
		});
	}

	private async confirmDialog() {
		await waitForPOSTResponse(this.page, async () => {
			await this.page.getByTestId("confirm-button").click();
		});
	}
}

/** Waits out the gap the loss confirm keeps between arming and accepting the second tap. */
async function waitOutLossConfirmMinGap(page: Page) {
	// biome-ignore lint/suspicious/noPlaywrightWaitForTimeout: the min gap after arming has no observable end
	await page.waitForTimeout(LOSS_CONFIRM_MIN_GAP_MS);
}
