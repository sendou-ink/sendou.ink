// What the map and the backdrop look like near the map's border, learned only
// from pixels that are surely one or the other: the backdrop from pixels well
// outside a shape guess, the map from pixels well inside it. A pixel in the
// uncertain band between is then judged by which model fits it better, so a
// mistake of the guess doesn't teach the models (the flaw of judging by the
// backdrop next to the current border, which can be a wall left out). Both are
// local: the backdrop's colour changes across the render, and the map's
// colours near one spot are walls and floors while a spawn pad or objective
// elsewhere can share the backdrop's hue.

import { boxBlur } from "./image-ops";

const CHANNELS = 3;
/** Box blur radius (three passes) of the backdrop's local plane fit, reaching across the uncertain band. */
const BACKDROP_FIT_RADIUS = 8;
/** Keeps the fitted plane's slope modest where few backdrop pixels are near, in pixels². */
const SLOPE_DAMPING = 64;
/** Share of the fit's weight under which there is too little backdrop near to predict it. */
const MIN_BACKDROP_WEIGHT = 0.02;
/** Training pixels further than this RGB distance from the first backdrop fit are left out of the second. */
const BACKDROP_OUTLIER_DISTANCE = 30;
/** Box blur radius (three passes) of the wider backdrop fit, used where the narrow one has no backdrop near. */
const WIDE_BACKDROP_FIT_RADIUS = 24;
/** The map's palettes are learned per tile of this side, from the tile and its neighbours this far around. */
const PALETTE_TILE = 32;
const PALETTE_TILE_REACH = 2;
/** Colours in a tile's palette. */
const PALETTE_SIZE = 8;
const PALETTE_ROUNDS = 10;
/** Most pixels a palette is learned from. */
const PALETTE_SAMPLES = 3000;
/** Fewest pixels a tile's palette is learned from, fewer reach further out for more. */
const PALETTE_MIN_SAMPLES = 200;

/** An image as raw pixels, `channels` bytes each, row by row. */
interface RawImage {
	width: number;
	height: number;
	channels: number;
	data: Uint8Array;
}

/** See the top of this file. */
export interface ColourModels {
	/** RGB distance of pixel `i`'s colour from the backdrop predicted there, `null` with no backdrop near. */
	backdropDistance: (i: number) => number | null;
	/** RGB distance of pixel `i`'s colour from the nearest colour of the map's palette around it. */
	mapDistance: (i: number) => number;
	/** The backdrop's colour predicted at pixel `i`, `null` with no backdrop near. */
	backdropColour: (i: number) => number[] | null;
}

/**
 * Models learned from `sureBackdrop` and `sureMap` (masks, 1 for pixels surely of it). The map's
 * palettes come from the sure map pixels also in `nearBorder`, i.e. what the map looks like near
 * its border there: walls, ledges, floors.
 */
export function learn({
	image,
	sureBackdrop,
	sureMap,
	nearBorder,
}: {
	image: RawImage;
	sureBackdrop: Uint8Array;
	sureMap: Uint8Array;
	/** Pixels the palette may be learned from, e.g. the map's part near its border. */
	nearBorder: Uint8Array;
}): ColourModels {
	const narrowBackdrop = robustFit(image, sureBackdrop, BACKDROP_FIT_RADIUS);
	const wideBackdrop = robustFit(image, sureBackdrop, WIDE_BACKDROP_FIT_RADIUS);
	const backdrop = (i: number) => narrowBackdrop(i) ?? wideBackdrop(i);
	const paletteAt = localPalettes(image, sureMap, nearBorder);
	const { channels, data } = image;
	const backdropColour = (i: number) => backdrop(i);
	return {
		backdropColour,
		backdropDistance: (i) => {
			const predicted = backdrop(i);
			if (!predicted) return null;
			let squared = 0;
			for (let channel = 0; channel < CHANNELS; channel++) {
				squared += (data[i * channels + channel] - predicted[channel]) ** 2;
			}
			return Math.sqrt(squared);
		},
		mapDistance: (i) => {
			let best = Number.POSITIVE_INFINITY;
			for (const colour of paletteAt(i)) {
				let squared = 0;
				for (let channel = 0; channel < CHANNELS; channel++) {
					squared += (data[i * channels + channel] - colour[channel]) ** 2;
				}
				best = Math.min(best, squared);
			}
			return Math.sqrt(best);
		},
	};
}

/**
 * {@link fitBackdrop}, fitted again without the training pixels far from the first fit: a strip
 * of the map among them (a faint wall) stands out from the blurred backdrop around it.
 */
function robustFit(image: RawImage, sure: Uint8Array, radius: number) {
	const { channels, data } = image;
	const first = fitBackdrop(image, sure, radius);
	const kept = sure.map((value, i) => {
		if (!value) return 0;
		const predicted = first(i);
		if (!predicted) return 1;
		let squared = 0;
		for (let channel = 0; channel < CHANNELS; channel++) {
			squared += (data[i * channels + channel] - predicted[channel]) ** 2;
		}
		return squared > BACKDROP_OUTLIER_DISTANCE ** 2 ? 0 : 1;
	});
	return fitBackdrop(image, kept, radius);
}

/**
 * The backdrop's colour at any pixel from a local plane fitted to the sure backdrop pixels around
 * it (weighted least squares with blurred moments), so its gradients carry over the band.
 */
function fitBackdrop(
	{ width, height, channels, data }: RawImage,
	sure: Uint8Array,
	radius: number,
) {
	const size = width * height;
	// moments in coordinates relative to the image's centre, keeping the numbers small
	const centreX = width / 2;
	const centreY = height / 2;
	const moments = Array.from(
		{ length: 6 + 3 * CHANNELS },
		() => new Float64Array(size),
	);
	const [w, wx, wy, wxx, wxy, wyy] = moments;
	for (let i = 0; i < size; i++) {
		if (!sure[i]) continue;
		const x = (i % width) - centreX;
		const y = Math.floor(i / width) - centreY;
		w[i] = 1;
		wx[i] = x;
		wy[i] = y;
		wxx[i] = x * x;
		wxy[i] = x * y;
		wyy[i] = y * y;
		for (let channel = 0; channel < CHANNELS; channel++) {
			const value = data[i * channels + channel];
			moments[6 + channel * 3][i] = value;
			moments[7 + channel * 3][i] = value * x;
			moments[8 + channel * 3][i] = value * y;
		}
	}
	for (const values of moments) {
		for (let pass = 0; pass < 3; pass++) {
			boxBlur(values, width, height, radius);
		}
	}

	return (i: number): number[] | null => {
		const sum = w[i];
		if (sum < MIN_BACKDROP_WEIGHT) return null;

		// shift the moments to the pixel's own position, where the plane's value is wanted
		const x0 = (i % width) - centreX;
		const y0 = Math.floor(i / width) - centreY;
		const mx = wx[i] - x0 * sum;
		const my = wy[i] - y0 * sum;
		const mxx = wxx[i] - 2 * x0 * wx[i] + x0 * x0 * sum + SLOPE_DAMPING * sum;
		const mxy = wxy[i] - x0 * wy[i] - y0 * wx[i] + x0 * y0 * sum;
		const myy = wyy[i] - 2 * y0 * wy[i] + y0 * y0 * sum + SLOPE_DAMPING * sum;

		return [0, 1, 2].map((channel) => {
			const c = moments[6 + channel * 3][i];
			const cx = moments[7 + channel * 3][i] - x0 * c;
			const cy = moments[8 + channel * 3][i] - y0 * c;
			// solve [[sum, mx, my], [mx, mxx, mxy], [my, mxy, myy]] · [a, b, d] = [c, cx, cy] for a
			const value = solve3(
				[sum, mx, my, mx, mxx, mxy, my, mxy, myy],
				[c, cx, cy],
			);
			return Math.min(Math.max(value ?? c / sum, 0), 255);
		});
	};
}

/** First unknown of a 3×3 linear system (row-major matrix), `null` when singular. */
function solve3(m: number[], [b0, b1, b2]: number[]) {
	const [a, b, c, d, e, f, g, h, k] = m;
	const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
	if (Math.abs(det) < 1e-9) return null;

	return (
		(b0 * (e * k - f * h) - b * (b1 * k - f * b2) + c * (b1 * h - e * b2)) / det
	);
}

/**
 * The map's palette around any pixel: k-means colours of the sure map pixels near the border in
 * the pixel's tile and its neighbours, reaching further out where there are too few.
 */
function localPalettes(
	{ width, height, channels, data }: RawImage,
	sureMap: Uint8Array,
	nearBorder: Uint8Array,
) {
	const columns = Math.ceil(width / PALETTE_TILE);
	const rows = Math.ceil(height / PALETTE_TILE);
	const byTile: number[][] = Array.from({ length: columns * rows }, () => []);
	for (let i = 0; i < width * height; i++) {
		if (!sureMap[i] || !nearBorder[i]) continue;
		const column = Math.floor((i % width) / PALETTE_TILE);
		const row = Math.floor(Math.floor(i / width) / PALETTE_TILE);
		byTile[row * columns + column].push(i);
	}

	const cache = new Map<number, number[][]>();
	const learnAt = (column: number, row: number) => {
		let pixels: number[] = [];
		for (
			let reach = PALETTE_TILE_REACH;
			reach <= Math.max(columns, rows) && pixels.length < PALETTE_MIN_SAMPLES;
			reach *= 2
		) {
			pixels = [];
			for (let r = row - reach; r <= row + reach; r++) {
				for (let c = column - reach; c <= column + reach; c++) {
					if (r >= 0 && c >= 0 && r < rows && c < columns) {
						pixels.push(...byTile[r * columns + c]);
					}
				}
			}
		}
		const step = Math.max(1, Math.floor(pixels.length / PALETTE_SAMPLES));
		return kMeans(
			pixels
				.filter((_, index) => index % step === 0)
				.map((i) => [0, 1, 2].map((channel) => data[i * channels + channel])),
		);
	};

	return (i: number) => {
		const column = Math.floor((i % width) / PALETTE_TILE);
		const row = Math.floor(Math.floor(i / width) / PALETTE_TILE);
		const tile = row * columns + column;
		let palette = cache.get(tile);
		if (!palette) {
			palette = learnAt(column, row);
			cache.set(tile, palette);
		}
		return palette;
	};
}

/** The main colours of the samples, by k-means started from colours spread over their brightness. */
function kMeans(samples: number[][]) {
	if (samples.length === 0) return [[128, 128, 128]];

	const byBrightness = [...samples].sort(
		(a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]),
	);
	let centres = Array.from(
		{ length: Math.min(PALETTE_SIZE, samples.length) },
		(_, index) =>
			byBrightness[
				Math.floor(((index + 0.5) * byBrightness.length) / PALETTE_SIZE)
			],
	);
	for (let round = 0; round < PALETTE_ROUNDS; round++) {
		const sums = centres.map(() => [0, 0, 0, 0]);
		for (const sample of samples) {
			let best = 0;
			let bestDistance = Number.POSITIVE_INFINITY;
			for (const [index, centre] of centres.entries()) {
				const distance =
					(sample[0] - centre[0]) ** 2 +
					(sample[1] - centre[1]) ** 2 +
					(sample[2] - centre[2]) ** 2;
				if (distance < bestDistance) {
					bestDistance = distance;
					best = index;
				}
			}
			for (let channel = 0; channel < CHANNELS; channel++) {
				sums[best][channel] += sample[channel];
			}
			sums[best][3]++;
		}
		centres = centres.map((centre, index) =>
			sums[index][3] > 0
				? [0, 1, 2].map((channel) => sums[index][channel] / sums[index][3])
				: centre,
		);
	}
	return centres;
}
