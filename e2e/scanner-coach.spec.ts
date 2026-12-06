import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as EventVersion from "~/features/scanner/core/event-version";
import type { DetectedEvent } from "~/features/scanner/core/events";
import { expect, test } from "./helpers/playwright";
import { MapPlannerPage } from "./pages/plans/map-planner-page";
import { ScannerCoachPage } from "./pages/scanner/scanner-coach-page";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Two games' events off real scans' game data zips, shifted onto one
 * timeline: a Splat Zones game played from the POV (0:05–3:23), then a cast
 * Rainmaker game (3:35–5:06). Seeded as the scan of a blank video as long, so
 * these tests read coach mode, not the detectors. The file holds them as
 * event version 1 wrote them.
 */
const COACH_EVENTS: DetectedEvent[] = EventVersion.readable(
	JSON.parse(
		fs.readFileSync(
			path.join(__dirname, "fixtures", "scanner-coach-events.json"),
			"utf-8",
		),
	),
);
const COACH_VOD_NAME = "scanner-coach-vod.webm";
const COACH_VOD_PATH = path.join(__dirname, "fixtures", COACH_VOD_NAME);
const CAST_GAME_STARTS_AT = 215;

test.describe("Scanner coach mode", () => {
	test("steps through a saved scan's coach events and coaches a cast from either team", async ({
		page,
	}) => {
		const coach = new ScannerCoachPage(page);
		await coach.goto(COACH_VOD_NAME);
		await expect(coach.locators.notFound).toBeVisible();

		await coach.seedScan({
			name: COACH_VOD_NAME,
			events: COACH_EVENTS,
		});
		await coach.reload();
		await expect(coach.locators.reopenPrompt).toBeVisible();
		await coach.openFile(COACH_VOD_PATH);

		await expect(coach.locators.gamesSummary).toHaveText("2 of 2 games");
		await expect(coach.eventEntry("Special used")).not.toHaveCount(0);

		await coach.selectCategory("Zone");
		const [first, second] = [
			coach.locators.eventEntries.nth(0),
			coach.locators.eventEntries.nth(1),
		];
		await coach.locators.nextEventButton.click();
		await expect(first).toHaveAttribute("aria-current", "true");
		await expect
			.poll(async () => Math.floor(await coach.currentTime()))
			.toBe(await coach.entryPosition(first));

		await coach.locators.nextEventButton.click();
		await expect(second).toHaveAttribute("aria-current", "true");
		await expect
			.poll(async () => Math.floor(await coach.currentTime()))
			.toBe(await coach.entryPosition(second));

		await coach.filterByMode("Rainmaker");
		await expect(coach.locators.gamesSummary).toHaveText("1 of 2 games");
		await coach.locators.playButton.click();
		await expect
			.poll(() => coach.currentTime())
			.toBeGreaterThanOrEqual(CAST_GAME_STARTS_AT);

		await expect(coach.locators.castPicker).toBeVisible();
		await coach.selectCategory("Opening");
		await expect(coach.eventEntry("Opening lost")).not.toHaveCount(0);

		await coach.castTeam({ game: 2, team: "Bravo" }).click();
		await expect(coach.eventEntry("Opening won")).not.toHaveCount(0);
		await expect(coach.eventEntry("Opening lost")).toHaveCount(0);
	});

	test("opens the paused moment of a game in the map planner", async ({
		page,
	}) => {
		const coach = new ScannerCoachPage(page);
		await coach.goto(COACH_VOD_NAME);
		await expect(coach.locators.notFound).toBeVisible();
		await coach.seedScan({ name: COACH_VOD_NAME, events: COACH_EVENTS });
		await coach.reload();
		await coach.openFile(COACH_VOD_PATH);

		await coach.selectCategory("Zone");
		await coach.locators.nextEventButton.click();
		const plannerPagePromise = page.context().waitForEvent("page");
		await coach.locators.plannerButton.click();

		const planner = new MapPlannerPage(await plannerPagePromise);
		for (const slot of [0, 4]) {
			await expect(planner.slot(slot)).not.toHaveAttribute(
				"aria-label",
				"Add player",
			);
		}
	});
});
