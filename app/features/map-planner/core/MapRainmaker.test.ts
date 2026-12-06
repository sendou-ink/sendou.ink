import { describe, expect, test } from "vitest";
import * as MapRainmaker from "./MapRainmaker";

describe("MapRainmaker.fromImagePixel", () => {
	test.each([
		{ why: "the full count on whole floor", counts: [100, 100], share: 1 },
		{ why: "the counts around a checkpoint", counts: [57, 12], share: 1 },
		{ why: "no floor", counts: [0, 0], share: 0 },
	] as Array<MapRainmaker.PixelCounts & { why: string }>)(
		"reads back $why",
		({ counts, share }) => {
			expect(
				MapRainmaker.fromImagePixel(
					...MapRainmaker.toImagePixel({ counts, share }),
				),
			).toEqual({ counts, share });
		},
	);

	test("reads the same counts from a pixel with its lowest bits flipped", () => {
		const [red, green, blue] = MapRainmaker.toImagePixel({
			counts: [57, 12],
			share: 1,
		});

		expect(
			MapRainmaker.fromImagePixel(red ^ 1, green ^ 1, blue).counts,
		).toEqual([57, 12]);
	});
});
