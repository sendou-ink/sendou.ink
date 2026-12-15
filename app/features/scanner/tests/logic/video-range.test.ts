import { describe, expect, test } from "vitest";
import type { Image } from "../../core/image";
import * as VideoRange from "../../core/video-range";

const SIZE = 256;
/** toFullRange measures every 4th pixel of every 4th row: 4096 samples here */
const SAMPLE_STEP = 4;

describe("VideoRange.toFullRange", () => {
	test("stretches a limited-range picture's black and white to 0 and 255", () => {
		const frame = hudFrame({ black: 16, white: 235, scene: 120 });

		const stretched = VideoRange.toFullRange(frame);

		expect(stretched).not.toBe(frame);
		expect(pixel(stretched, 0, 0)).toEqual([0, 0, 0, 255]);
		expect(pixel(stretched, 1, 0)).toEqual([255, 255, 255, 255]);
		expect(pixel(stretched, 2, 0)).toEqual([121, 121, 121, 255]);
	});

	test("leaves the captured pixels untouched", () => {
		const frame = hudFrame({ black: 16, white: 235, scene: 120 });
		const before = frame.data.slice();

		VideoRange.toFullRange(frame);

		expect(frame.data).toEqual(before);
	});

	test.each([
		{ why: "a full-range picture", black: 0, white: 255, scene: 120 },
		{ why: "true white over a lifted dark", black: 30, white: 255, scene: 120 },
		{ why: "true black under a dim white", black: 0, white: 220, scene: 120 },
		{ why: "a dark screen", black: 0, white: 40, scene: 10 },
	])("leaves $why as it is", ({ black, white, scene }) => {
		const frame = hudFrame({ black, white, scene });

		expect(VideoRange.toFullRange(frame)).toBe(frame);
	});

	test("stretches a limited-range picture with a few pixels ringing past its levels", () => {
		const frame = hudFrame({ black: 20, white: 230, scene: 120 });
		for (let row = 0; row < 4; row++) setSample(frame, 3, row, 255);
		for (let row = 0; row < 30; row++) setSample(frame, 4, row, 0);

		expect(VideoRange.toFullRange(frame)).not.toBe(frame);
	});
});

/** Gray RGBA frame of `scene` with the first sample column `black` and the second `white`. */
function hudFrame({
	black,
	white,
	scene,
}: {
	black: number;
	white: number;
	scene: number;
}): Image {
	const data = new Uint8Array(SIZE * SIZE * 4);
	for (let i = 0; i < data.length; i += 4) {
		data.set([scene, scene, scene, 255], i);
	}
	const frame = { rows: SIZE, cols: SIZE, channels: 4, data };
	for (let row = 0; row < SIZE / SAMPLE_STEP; row++) {
		setSample(frame, 0, row, black);
		setSample(frame, 1, row, white);
	}
	return frame;
}

function setSample(frame: Image, column: number, row: number, level: number) {
	const i = (row * SAMPLE_STEP * SIZE + column * SAMPLE_STEP) * 4;
	frame.data.set([level, level, level], i);
}

function pixel(frame: Image, column: number, row: number) {
	const i = (row * SAMPLE_STEP * SIZE + column * SAMPLE_STEP) * 4;
	return Array.from(frame.data.slice(i, i + 4));
}
