import { describe, expect, test } from "vitest";
import { SITE_LOGO_GEOMETRY } from "./site-logo-geometry";
import * as WaveLogoSinking from "./WaveLogoSinking";
import type { WaveLogoGeometry } from "./wave-logo-types";

const WAVELENGTH = 114.5;

function geometryWithSegments(
	segments: WaveLogoGeometry["segments"],
): WaveLogoGeometry {
	return { ...SITE_LOGO_GEOMETRY, segments };
}

describe("WaveLogoSinking.motion", () => {
	test("drifts the site's logo by whole wavelengths read from its lines", () => {
		const motion = WaveLogoSinking.motion(SITE_LOGO_GEOMETRY);

		expect(motion?.driftBy).toBeCloseTo(WAVELENGTH * 2, 1);
		expect(motion?.repeat.offsets).toHaveLength(2);
		expect(motion?.repeat.offsets[0]).toBeCloseTo(-WAVELENGTH, 1);
		expect(motion?.repeat.offsets[1]).toBeCloseTo(-WAVELENGTH * 2, 1);
	});

	test("repeats the lines far enough to cover the S at the end of the drift", () => {
		const motion = WaveLogoSinking.motion(SITE_LOGO_GEOMETRY)!;
		const leftEndAfterDrift =
			motion.repeat.x + Math.min(...motion.repeat.offsets) + motion.driftBy;

		expect(leftEndAfterDrift).toBeLessThanOrEqual(SITE_LOGO_GEOMETRY.glyph.x);
	});

	test("rises until the bottom ink's surface is above the S", () => {
		const motion = WaveLogoSinking.motion(SITE_LOGO_GEOMETRY)!;
		const surface = SITE_LOGO_GEOMETRY.segments.find(
			(segment) => segment.ink === "b",
		)!;
		const surfaceLine = SITE_LOGO_GEOMETRY.lines[surface.row];
		const surfaceTopEdge = surfaceLine.y - surface.strokeWidth / 2;

		expect(surfaceTopEdge - motion.riseBy).toBeLessThan(
			SITE_LOGO_GEOMETRY.glyph.y,
		);
		expect(motion.riseBy).toBeLessThan(SITE_LOGO_GEOMETRY.viewBox.side);
	});

	test("drifts a line without waves only as far as it reaches past the S, with no repeats", () => {
		const motion = WaveLogoSinking.motion(
			geometryWithSegments([
				{
					key: "3",
					row: 3,
					ink: "b",
					d: "M-100 20C-50 20 50 20 100 20",
					takeoverStep: 0,
					strokeWidth: 32,
				},
			]),
		);

		expect(motion?.driftBy).toBeCloseTo(100 + SITE_LOGO_GEOMETRY.glyph.x);
		expect(motion?.repeat.offsets).toEqual([]);
	});

	test("returns null without a line of the bottom ink", () => {
		const motion = WaveLogoSinking.motion(
			geometryWithSegments(
				SITE_LOGO_GEOMETRY.segments.filter((segment) => segment.ink === "a"),
			),
		);

		expect(motion).toBeNull();
	});
});
