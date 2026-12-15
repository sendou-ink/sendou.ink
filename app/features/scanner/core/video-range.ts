/**
 * Limited-range video shown as full range. A capture card or OBS source with
 * its color range set wrong hands over a picture whose black sits at ~16 and
 * whose white tops out at ~235, so every HUD element reads grayer than the
 * detectors' thresholds expect: the timer box's dark probes cross their
 * cap and the icon strip's ink loses the contrast its status reads need. A
 * frame with neither a black nor a white anywhere is that picture, and is
 * stretched back to full range before any detector sees it. A full-range
 * frame always holds both (HUD text is white, a dark screen is black).
 */
import * as Decisions from "./decisions";
import type { Image } from "./image";

/** 8-bit limited ("TV") range levels of BT.601/709 video */
const LIMITED_BLACK = 16;
const LIMITED_WHITE = 235;
/** Every SAMPLE_STEP-th pixel of every SAMPLE_STEP-th row is measured. */
const SAMPLE_STEP = 4;
/** Share of sampled pixels the floor's darkest channel may undershoot: compression rings below black. */
const FLOOR_PERCENTILE = 0.01;
/** Share of sampled pixels the ceiling's brightest channel may overshoot. */
const CEILING_PERCENTILE = 0.999;
/** A limited-range picture's floor: its black level. Full-range fixtures read 0-21, the limited captures 31+. */
const LIMITED_FLOOR_MIN = LIMITED_BLACK;
/** A limited-range picture's ceiling: its white plus compression overshoot. Every full-range fixture reads 254+, the limited captures 229-234. */
const LIMITED_CEILING_MAX = 244;

const FULL_RANGE_LUT = (() => {
	const lut = new Uint8Array(256);
	for (let v = 0; v < 256; v++) {
		const stretched =
			((v - LIMITED_BLACK) * 255) / (LIMITED_WHITE - LIMITED_BLACK);
		lut[v] = Math.min(255, Math.max(0, Math.round(stretched)));
	}
	return lut;
})();

/**
 * `frame` stretched from limited to full range when it is a limited-range
 * picture (a copy, alpha kept), otherwise `frame` itself.
 */
export function toFullRange(frame: Image): Image {
	if (!isLimitedRange(frame)) return frame;
	const { data, channels } = frame;
	const out = new Uint8Array(data.length);
	if (channels !== 4) {
		for (let i = 0; i < data.length; i++) out[i] = FULL_RANGE_LUT[data[i]!]!;
		return { ...frame, data: out };
	}
	for (let i = 0; i < data.length; i += 4) {
		out[i] = FULL_RANGE_LUT[data[i]!]!;
		out[i + 1] = FULL_RANGE_LUT[data[i + 1]!]!;
		out[i + 2] = FULL_RANGE_LUT[data[i + 2]!]!;
		out[i + 3] = data[i + 3]!;
	}
	return { ...frame, data: out };
}

function isLimitedRange(frame: Image): boolean {
	const { data, channels, rows, cols } = frame;
	const colorChannels = Math.min(channels, 3);
	const floorCounts = new Uint32Array(256);
	const ceilingCounts = new Uint32Array(256);
	let samples = 0;
	for (let y = 0; y < rows; y += SAMPLE_STEP) {
		for (let x = 0; x < cols; x += SAMPLE_STEP) {
			const i = (y * cols + x) * channels;
			let min = 255;
			let max = 0;
			for (let c = 0; c < colorChannels; c++) {
				const v = data[i + c]!;
				if (v < min) min = v;
				if (v > max) max = v;
			}
			floorCounts[min]!++;
			ceilingCounts[max]!++;
			samples++;
		}
	}
	if (samples === 0) return false;

	return (
		Decisions.atMost(
			"video-range:LIMITED_CEILING_MAX",
			percentile(ceilingCounts, samples, CEILING_PERCENTILE),
			LIMITED_CEILING_MAX,
		) &&
		Decisions.atLeast(
			"video-range:LIMITED_FLOOR_MIN",
			percentile(floorCounts, samples, FLOOR_PERCENTILE),
			LIMITED_FLOOR_MIN,
		)
	);
}

function percentile(counts: Uint32Array, total: number, share: number) {
	let seen = 0;
	for (let v = 0; v < counts.length; v++) {
		seen += counts[v]!;
		if (seen >= total * share) return v;
	}
	return counts.length - 1;
}
