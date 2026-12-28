import { describe, expect, test } from "vitest";
import { SITE_LOGO_GEOMETRY } from "./site-logo-geometry";
import * as WaveLogoShapes from "./WaveLogoShapes";
import type { WaveLogoGeometry } from "./wave-logo-types";

type Segment = WaveLogoGeometry["segments"][number];

const segment = (d: string): Segment => ({
	key: d,
	row: 0,
	ink: "a",
	d,
	takeoverStep: null,
	strokeWidth: 32,
});

describe("WaveLogoShapes.ofSegments", () => {
	test("draws the site's logo from two shapes", () => {
		const { shapes, lines } = WaveLogoShapes.ofSegments(
			SITE_LOGO_GEOMETRY.segments,
		);

		expect(shapes).toHaveLength(2);
		expect(lines.map((line) => line.segment)).toEqual(
			SITE_LOGO_GEOMETRY.segments,
		);
	});

	test("places a line that is another one moved down, rounding aside", () => {
		const { shapes, lines } = WaveLogoShapes.ofSegments([
			segment("M-10 1.25C-5 0 5 0 10 1.25"),
			segment("M-10 21.75C-5 20.51 5 20.5 10 21.75"),
		]);

		expect(shapes).toEqual(["M-10 1.25C-5 0 5 0 10 1.25"]);
		expect(lines.map(({ shapeIndex, y }) => ({ shapeIndex, y }))).toEqual([
			{ shapeIndex: 0, y: 0 },
			{ shapeIndex: 0, y: 20.5 },
		]);
	});

	test.each([
		{ why: "another height", d: "M-10 20C-5 10 5 10 10 20" },
		{ why: "moved sideways", d: "M-8 20C-3 15 7 15 12 20" },
		{ why: "more curves", d: "M-10 20C-5 15 5 15 10 20C15 15 20 15 25 20" },
	])("keeps a line of its own shape: $why", ({ d }) => {
		const { shapes } = WaveLogoShapes.ofSegments([
			segment("M-10 0C-5 -5 5 -5 10 0"),
			segment(d),
		]);

		expect(shapes).toHaveLength(2);
	});
});
