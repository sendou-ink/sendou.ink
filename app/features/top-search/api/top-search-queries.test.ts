import { beforeEach, describe, expect, test } from "vitest";
import * as XRankPlacementFactory from "~/db/seed/factories/XRankPlacementFactory";
import { readQuery } from "~/utils/Test";
import { PLACEMENTS_PAGE_SIZE } from "../top-search-constants";
import { topSearchSearchParams } from "../top-search-search-params";
import { topSearchPage } from "../top-search-urls";
import * as queries from "./top-search-queries";

const PLACED_ON = { month: 3, year: 2024 };
const PLACEMENTS_COUNT = PLACEMENTS_PAGE_SIZE + 2;

const topSearchPlacements = (
	values: Partial<Parameters<typeof queries.topSearchPlacements>[0]> = {},
) =>
	readQuery(() =>
		queries.topSearchPlacements({
			...topSearchSearchParams.parse(new URLSearchParams()),
			...values,
		}),
	);

describe("topSearchPlacements", () => {
	beforeEach(async () => {
		for (let rank = 1; rank <= PLACEMENTS_COUNT; rank++) {
			await XRankPlacementFactory.create({
				playerSplId: `player-${rank}`,
				rank,
				...PLACED_ON,
			});
		}
	});

	test("returns the slice of the page", async () => {
		const data = await topSearchPlacements({ page: 2 });

		expect(data.placements.map((placement) => placement.rank)).toEqual([
			PLACEMENTS_PAGE_SIZE + 1,
			PLACEMENTS_PAGE_SIZE + 2,
		]);
		expect(data.currentPage).toBe(2);
		expect(data.pagesCount).toBe(2);
	});

	test("redirects a page past the last to the last one, keeping the filters", async () => {
		const response = await topSearchPlacements({
			...PLACED_ON,
			page: 5,
		}).catch((error) => error);

		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toBe(
			topSearchSearchParams.href(topSearchPage(), { ...PLACED_ON, page: 2 }),
		);
	});
});
