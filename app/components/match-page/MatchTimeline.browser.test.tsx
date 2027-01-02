import { describe, expect, test } from "vitest";
import { databaseTimestampToInstant } from "~/utils/dates";
import { render } from "~/utils/test-render";
import { MatchTimeline, type TimelineMap } from "./MatchTimeline";

type Scoreboard = NonNullable<TimelineMap["scoreboard"]>;

const PLAYER: Scoreboard["alpha"][number] = {
	name: "Scanned player",
	weaponSplId: 40,
	ka: 12,
	d: 4,
	s: 3,
	paint: 1102,
};

const TIMELINES: Awaited<ReturnType<NonNullable<Scoreboard["timelines"]>>> = {
	objective: [
		{
			t: 0,
			data: {
				time: 300,
				score: [100, 100],
				penalty: [null, null],
				control: null,
			},
		},
		{
			t: 60,
			data: {
				time: 240,
				score: [40, 100],
				penalty: [null, null],
				control: 0,
			},
		},
	],
};

function renderTimeline(scoreboard: Partial<Scoreboard>) {
	return render(() => (
		<MatchTimeline
			teams={{ alpha: { name: "Alpha" }, bravo: { name: "Bravo" } }}
			maps={[
				{
					stageId: 1,
					mode: "SZ",
					timestamp: databaseTimestampToInstant(0),
					winner: "ALPHA",
					rosters: { alpha: [], bravo: [] },
					scoreboard: {
						scores: [100, 0],
						objectiveScores: [60, 25],
						alpha: [PLAYER],
						bravo: [],
						...scoreboard,
					},
				},
			]}
		/>
	));
}

describe("MatchTimeline", () => {
	test("shows a knockout's loser the score of the last counter read before the details are opened", async () => {
		const screen = await renderTimeline({});

		await expect.element(screen.getByText("(25)")).toBeVisible();
	});

	test("reads the scanned samples only once the details are opened, showing the stats meanwhile", async () => {
		const answer = Promise.withResolvers<typeof TIMELINES>();
		let readsCount = 0;
		const screen = await renderTimeline({
			timelines: () => {
				readsCount++;
				return answer.promise;
			},
		});
		expect(readsCount).toBe(0);

		const chart = screen.getByRole("img", { name: "Alpha / Bravo" });
		await screen.getByRole("button", { name: "Details" }).click();

		await expect.element(screen.getByText("Scanned player")).toBeVisible();
		await expect.element(chart).not.toBeInTheDocument();

		answer.resolve(TIMELINES);

		await expect.element(chart).toBeVisible();
		expect(readsCount).toBe(1);
	});
});
