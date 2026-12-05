import { strFromU8 } from "fflate";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { expect, impersonate, test } from "./helpers/playwright";
import { LogInPopover } from "./pages/layout/log-in-popover";
import {
	FIXTURE_GAME,
	FIXTURE_VOD,
	fixtureFramePath,
} from "./pages/scanner/fixture-game";
import { ScannerCoachPage } from "./pages/scanner/scanner-coach-page";
import { SCAN_TIMEOUT, ScannerPage } from "./pages/scanner/scanner-page";
import { NewVodPage } from "./pages/vods/new-vod-page";

const GAME = FIXTURE_GAME;
const VOD = FIXTURE_VOD;

/**
 * Scanning is CPU heavy, so the video is scanned once and everything the scanner offers for a
 * scanned file is checked off that one scan, and the tests of this file run one at a time.
 */
test.describe("Scanner", () => {
	test.describe.configure({ mode: "default" });

	test("reads a screenshot in the debug view", async ({ page }) => {
		test.setTimeout(90_000);
		const scanner = new ScannerPage(page);
		await scanner.goto();

		await scanner.chooseFile(fixtureFramePath("results"));

		await expect(scanner.locators.main).toContainText(
			`scores [${GAME.scores.join(",")}] · ${GAME.lobby} · ${GAME.mode} · ${GAME.stage}`,
			{ timeout: SCAN_TIMEOUT },
		);
	});

	test("scans a video file into a match card with exports, coach mode, a prefilled VoD and deletion", async ({
		page,
		factories,
	}) => {
		test.setTimeout(180_000);
		const scanner = new ScannerPage(page);
		const coach = new ScannerCoachPage(page);

		await test.step("Scanning the file shows the game as a match card with every player", async () => {
			await scanner.goto();
			await scanner.scanFile(VOD.path);

			await expectScannedGame(scanner);
			await scanner.locators.showDetailsButton.click();
			for (const player of [...GAME.winners, ...GAME.losers]) {
				await expect(scanner.locators.main).toContainText(player);
			}
		});

		await test.step("The matches export as a CSV row per game", async () => {
			const rows = await scanner.matchesCsvRows();

			expect(rows).toHaveLength(1);
			const [game] = rows;
			expect(Number(game.t_seconds)).toBeGreaterThanOrEqual(
				VOD.introSeconds.from,
			);
			expect(Number(game.t_seconds)).toBeLessThan(VOD.introSeconds.to);
			expect(game).toEqual(
				expect.objectContaining({
					source: VOD.name,
					lobby: GAME.lobby,
					mode: GAME.mode,
					stage: GAME.stage,
					result: "WIN",
					score_for: String(GAME.scores[0]),
					score_against: String(GAME.scores[1]),
					weapon: GAME.pov.weapon,
					ka: String(GAME.pov.ka),
					d: String(GAME.pov.d),
					s: String(GAME.pov.s),
				}),
			);
		});

		const scanLog =
			await test.step("A game's data downloads as a zip of its frames, reads and the scan's log", async () => {
				const files = await scanner.gameDataFiles();
				const names = Object.keys(files);
				const events: { type: string; t: number; frame?: string }[] =
					JSON.parse(strFromU8(files["events.json"]!));
				const log = strFromU8(files["scan-log.json"]!);
				const loggedTimes = new Set(
					JSON.parse(log).lanes.flatMap((lane: { frames: [number][] }) =>
						lane.frames.map(([t]) => t),
					),
				);

				expect(names).toContain("match.json");
				expect(
					names.some((name) =>
						/^frames\/[^/]+-MapStart-[^/]+\/frame\.webp$/.test(name),
					),
				).toBe(true);
				expect(
					events.some(
						(event) =>
							event.type === "MapStart" &&
							files[`${event.frame}/expected.json`] !== undefined,
					),
				).toBe(true);
				expect(events.every((event) => loggedTimes.has(event.t))).toBe(true);

				return log;
			});

		await test.step("A logged out visitor is asked to log in before adding the file to VoDs", async () => {
			await scanner.locators.addToVodsLoggedOutButton.click();

			await expect(new LogInPopover(page).locators.logInButton).toBeVisible();
			await page.keyboard.press("Escape");
		});

		await test.step("The game opens in coach mode at its intro, and plays again after a reload once the file is given again", async () => {
			await scanner.locators.openInCoachModeLink.click();

			await expect(coach.locators.title).toBeVisible();
			await expect(coach.locators.gamesSummary).toHaveText("1 of 1 games");
			await expect(coach.locators.noEvents).toBeVisible();
			await expect
				.poll(() => coach.currentTime())
				.toBeGreaterThanOrEqual(VOD.introSeconds.from);
			const startedAt = await coach.currentTime();
			expect(startedAt).toBeLessThan(VOD.introSeconds.to);

			await coach.locators.forwardSecondsButton.click();
			await expect
				.poll(() => coach.currentTime())
				.toBeGreaterThan(startedAt + 4);

			await coach.reload();
			await expect(coach.locators.reopenPrompt).toBeVisible();
			await coach.openFile(VOD.path);
			const reopenedAt = await coach.currentTime();
			await coach.locators.playButton.click();
			await expect.poll(() => coach.currentTime()).toBeGreaterThan(reopenedAt);
		});

		await test.step("The scan is kept in the browser: the match card and the scan's log are the same on a later visit", async () => {
			await scanner.gotoVod(VOD.name);
			await expectScannedGame(scanner);

			await scanner.locators.showDetailsButton.click();
			const reopened = await scanner.gameDataFiles();
			expect(strFromU8(reopened["scan-log.json"]!)).toBe(scanLog);

			await scanner.goto();
			await scanner.sessionLink(VOD.name).click();
			await expectScannedGame(scanner);
		});

		await test.step("A user who can add VoDs gets a new VoD prefilled from the scan", async () => {
			await factories.UserFactory.grant(NZAP_TEST_ID, {
				roles: ["VIDEO_ADDER"],
			});
			await impersonate(page, NZAP_TEST_ID);
			await scanner.gotoVod(VOD.name);

			await scanner.locators.addToVodsButton.click();

			const newVodMatch = new NewVodPage(page).match(0);
			await expect(newVodMatch.locators.startsAt).toHaveValue(
				VOD.introTimestamp,
			);
			await expect(newVodMatch.modeRadio(GAME.mode)).toBeChecked();
			await expect(newVodMatch.locators.stageSelect).toContainText(GAME.stage);
			await expect(newVodMatch.locators.weaponSelect).toContainText(
				GAME.pov.weapon,
			);
		});

		await test.step("Deleting the scan empties the sessions list", async () => {
			await scanner.gotoVod(VOD.name);
			await expectScannedGame(scanner);

			await scanner.deleteScan();

			await expect(scanner.locators.noSessionsText).toBeVisible();
			await expect(scanner.sessionLink(VOD.name)).toHaveCount(0);
		});
	});

	test("tells when an opened VoD is no longer saved", async ({ page }) => {
		const scanner = new ScannerPage(page);
		await scanner.gotoVod("missing.webm");

		await expect(scanner.locators.notFound).toBeVisible();
	});
});

async function expectScannedGame(scanner: ScannerPage) {
	for (const text of GAME.card) {
		await expect(scanner.locators.main).toContainText(text);
	}
}
