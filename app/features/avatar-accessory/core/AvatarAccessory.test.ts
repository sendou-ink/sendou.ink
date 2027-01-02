import { describe, expect, test } from "vitest";
import * as AvatarAccessory from "./AvatarAccessory";

describe("AvatarAccessory.availableAt", () => {
	test.each([
		{
			why: "day before the season",
			date: "2026-11-30T23:59:59Z",
			expected: [],
		},
		{
			why: "first day of the season",
			date: "2026-12-01T00:00:00Z",
			expected: ["SANTA_HAT"],
		},
		{
			why: "last moment of the season",
			date: "2026-12-25T23:59:59Z",
			expected: ["SANTA_HAT"],
		},
		{ why: "day after the season", date: "2026-12-26T00:00:00Z", expected: [] },
		{ why: "middle of the year", date: "2026-06-15T12:00:00Z", expected: [] },
	])("$why", ({ date, expected }) => {
		expect(AvatarAccessory.availableAt(Temporal.Instant.from(date))).toEqual(
			expected,
		);
	});
});

describe("AvatarAccessory.expiresAt", () => {
	test("is the start of the day after the season ends", () => {
		expect(
			AvatarAccessory.expiresAt(
				"SANTA_HAT",
				Temporal.Instant.from("2026-12-08T15:00:00Z"),
			),
		).toEqual(Temporal.Instant.from("2026-12-26T00:00:00Z"));
	});
});

describe("AvatarAccessory.clampPlacement", () => {
	test.each([
		{
			why: "keeps an in-range placement",
			input: { x: 0.5, y: 0.3, width: 0.8, rotation: 10 },
			expected: { x: 0.5, y: 0.3, width: 0.8, rotation: 10 },
		},
		{
			why: "moves the center back onto the avatar",
			input: { x: -0.4, y: 1.7, width: 0.8, rotation: 0 },
			expected: { x: 0, y: 1, width: 0.8, rotation: 0 },
		},
		{
			why: "limits the width",
			input: { x: 0.5, y: 0.5, width: 99, rotation: 0 },
			expected: {
				x: 0.5,
				y: 0.5,
				width: AvatarAccessory.MAX_WIDTH,
				rotation: 0,
			},
		},
		{
			why: "wraps a rotation past 180",
			input: { x: 0.5, y: 0.5, width: 0.8, rotation: 270 },
			expected: { x: 0.5, y: 0.5, width: 0.8, rotation: -90 },
		},
		{
			why: "wraps a rotation past -180",
			input: { x: 0.5, y: 0.5, width: 0.8, rotation: -190 },
			expected: { x: 0.5, y: 0.5, width: 0.8, rotation: 170 },
		},
	])("$why", ({ input, expected }) => {
		expect(
			AvatarAccessory.clampPlacement({ ...input, flipped: false }),
		).toEqual({ ...expected, flipped: false });
	});
});

describe("AvatarAccessory.layerBox", () => {
	test("centers the box on the placement with the picture's aspect ratio", () => {
		const box = AvatarAccessory.layerBox("SANTA_HAT", {
			x: 0.5,
			y: 0.25,
			width: 0.64,
			rotation: 15,
			flipped: true,
		});

		expect(box.left).toBeCloseTo(0.18);
		expect(box.width).toBeCloseTo(0.64);
		expect(box.height).toBeCloseTo(0.421);
		expect(box.top).toBeCloseTo(0.25 - 0.421 / 2);
		expect(box.rotation).toBe(15);
		expect(box.flipped).toBe(true);
	});
});

describe("AvatarAccessory.layerSvg", () => {
	const placement = {
		x: 0.5,
		y: 0.25,
		width: 0.64,
		rotation: 15,
		flipped: false,
	};
	const layerSvg = (flipped: boolean) =>
		AvatarAccessory.layerSvg({
			id: "SANTA_HAT",
			placement: { ...placement, flipped },
			sizePx: 240,
			imageHref: "data:image/webp;base64,AAAA",
		});

	test("draws the picture in the placement's box, rotated around its center", () => {
		const svg = layerSvg(false);

		expect(svg).toContain(
			'x="180" y="39.5" width="640" height="421" preserveAspectRatio="none"',
		);
		expect(svg).toContain(
			'transform="translate(500 250) rotate(15) scale(1 1) translate(-500 -250)"',
		);
	});

	test("mirrors a flipped accessory", () => {
		expect(layerSvg(true)).toContain("scale(-1 1)");
	});
});
