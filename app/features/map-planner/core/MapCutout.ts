/**
 * Cuts a map out of its render, which shows the map sharp over a heavily blurred backdrop:
 * the backdrop has no hard edge anywhere, the map has a crisp rim all the way round. So
 * every hard edge is a barrier, what the image's border reaches without crossing one is
 * backdrop, and the rest is the map. What the edges alone get wrong is told per map in its
 * {@link Settings}: how hard an edge has to be, and {@link Fix}es for single regions.
 * No DOM and no Node: runs in the map tool's page and in the map scripts alike.
 */

import * as v from "valibot";

/** A region told to be map (1) or backdrop (0), by a point inside it in render pixels. */
export type Fix = [x: number, y: number, isMap: 0 | 1];

/** How a map is cut out of its render. */
export interface Settings {
	/** Gradient (Sobel on the lightly blurred greyscale render) counted as a hard edge. The backdrop tops out near 10. */
	edgeThreshold: number;
	/** Pixels the edges are grown by, so the backdrop can't get in through a break in the rim. */
	barrierRadius: number;
	/** Whether backdrop seen through a gap in the map, an enclosed bright orange or blue region, is cut out too. */
	removeGaps: boolean;
	/** Pixels taken off the map's rim. */
	shrink: number;
	/** Pixels the rim's alpha is softened over. */
	feather: number;
	/** Width of the rim made grey: the map's rim is neutral, colour there is backdrop bled in. */
	defringe: number;
	fixes: Fix[];
}

/** The settings of a map nothing is told about. */
export const DEFAULT_SETTINGS: Settings = {
	edgeThreshold: 40,
	barrierRadius: 2,
	removeGaps: true,
	shrink: 1,
	feather: 1,
	defringe: 3,
	fixes: [],
};

/** A map's entry in the settings file: only what differs from {@link DEFAULT_SETTINGS}. */
export const STORED_SETTINGS_SCHEMA = v.partial(
	v.strictObject({
		edgeThreshold: v.number(),
		barrierRadius: v.number(),
		removeGaps: v.boolean(),
		shrink: v.number(),
		feather: v.number(),
		defringe: v.number(),
		fixes: v.array(
			v.tuple([v.number(), v.number(), v.picklist([0, 1])]) as v.GenericSchema<
				Fix,
				Fix
			>,
		),
	}),
);

/** See {@link STORED_SETTINGS_SCHEMA}. */
export type StoredSettings = v.InferOutput<typeof STORED_SETTINGS_SCHEMA>;

/** What {@link segment} finds: the costly half of a cutout, redone only when the edges change. */
export interface Segmentation {
	/** 1 where the map is. */
	mask: Uint8Array;
	/** The region each pixel is in, the regions being what the edges enclose; 0 on an edge. */
	regions: Int32Array;
	gapsRemoved: number;
}

/** A finished cutout, see {@link cut}. */
export interface Cutout {
	/** 1 where the map is, fixes and shrink applied. */
	mask: Uint8Array;
	/** The render's pixels (RGBA) with the backdrop transparent. */
	pixels: Uint8ClampedArray<ArrayBuffer>;
	/** The box around the map's pixels, `null` when nothing is left. */
	box: { x: number; y: number; width: number; height: number } | null;
}

/** A gap region smaller than this many pixels is kept: ink, icons. */
const GAP_MIN_AREA = 150;
/** Saturation and value (0–255) the mean colour of a gap region exceeds. */
const GAP_MIN_SATURATION = 50;
const GAP_MIN_VALUE = 140;
/** The regions' borders are edges this share of the edge threshold. */
const REGION_EDGE_FACTOR = 0.75;
/** A piece of the mask up to twice this wide is a stray edge when it reaches far from the rest of the map: an edge with its barrier. */
const STRAY_EDGE_WIDTH = 5;
/** A piece up to twice this wide is one too unless it is white. */
const NARROW_EDGE_WIDTH = 3;
const STRAY_EDGE_MIN_AREA = 40;
/** Lightest channel of a pixel that is white, and the share of such pixels that makes a thin piece a wall or post. */
const WHITE_MIN = 205;
const WALL_WHITE_SHARE = 0.5;
/** How far from the rest of the map a thin white piece may reach and still be a wall of it. */
const WALL_REACH = 24;
/** A fix on an edge takes the nearest region within this many pixels. */
const FIX_REACH = 4;
/** Around a region fixed to backdrop, within the first, anything up to twice the second wide goes with it. */
const LEFTOVER_REACH = 10;
const LEFTOVER_WIDTH = 2;
/** Sigma 1 Gaussian. */
const BLUR_KERNEL = [0.0545, 0.2442, 0.4026, 0.2442, 0.0545];

/** The settings with what a map's entry in the settings file says. */
export function settingsOf(stored: StoredSettings | undefined): Settings {
	return { ...DEFAULT_SETTINGS, ...stored };
}

/** What of the settings differs from the defaults, `undefined` when nothing does. */
export function storedOf(settings: Settings): StoredSettings | undefined {
	const stored: StoredSettings = {};
	if (settings.edgeThreshold !== DEFAULT_SETTINGS.edgeThreshold) {
		stored.edgeThreshold = settings.edgeThreshold;
	}
	if (settings.barrierRadius !== DEFAULT_SETTINGS.barrierRadius) {
		stored.barrierRadius = settings.barrierRadius;
	}
	if (settings.removeGaps !== DEFAULT_SETTINGS.removeGaps) {
		stored.removeGaps = settings.removeGaps;
	}
	if (settings.shrink !== DEFAULT_SETTINGS.shrink) {
		stored.shrink = settings.shrink;
	}
	if (settings.feather !== DEFAULT_SETTINGS.feather) {
		stored.feather = settings.feather;
	}
	if (settings.defringe !== DEFAULT_SETTINGS.defringe) {
		stored.defringe = settings.defringe;
	}
	if (settings.fixes.length > 0) stored.fixes = settings.fixes;

	return Object.keys(stored).length > 0 ? stored : undefined;
}

/** The map cut out of a render given as RGBA pixels. */
export function cut(
	rgba: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number,
	settings: Settings,
): Cutout {
	return finish(
		rgba,
		width,
		height,
		segment(rgba, width, height, settings),
		settings,
	);
}

/** Tells map from backdrop by the render's edges. Depends on the edge threshold, the barrier radius and the gaps setting only. */
export function segment(
	rgba: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number,
	settings: Pick<Settings, "edgeThreshold" | "barrierRadius" | "removeGaps">,
): Segmentation {
	const size = width * height;
	const gradient = sobel(
		blurred(greyOf(rgba, size), width, height),
		width,
		height,
	);

	const barrier = dilated(
		exceeding(gradient, settings.edgeThreshold),
		width,
		height,
		settings.barrierRadius,
	);
	const backdrop = dilated(
		reachedFromBorder(inverted(barrier), width, height),
		width,
		height,
		settings.barrierRadius,
	);
	let mask = holesFilled(
		largestPart(inverted(backdrop), width, height),
		width,
		height,
	);

	const regionEdges = dilated(
		exceeding(gradient, settings.edgeThreshold * REGION_EDGE_FACTOR),
		width,
		height,
		1,
	);
	const { labels: regions, sizes } = labelled(
		inverted(regionEdges),
		width,
		height,
	);

	const gaps = settings.removeGaps
		? gapRegions({ rgba, mask, regions, sizes })
		: new Set<number>();
	if (gaps.size > 0) {
		const holes = new Uint8Array(size);
		for (let i = 0; i < size; i++) if (gaps.has(regions[i])) holes[i] = 1;
		growIntoRim({ holes, rgba, mask, width, height });
		for (let i = 0; i < size; i++) if (holes[i]) mask[i] = 0;
	}

	dropStrayEdges(mask, rgba, width, height);
	mask = largestPart(mask, width, height);
	mask = dilated(eroded(mask, width, height, 1), width, height, 1);
	return { mask, regions, gapsRemoved: gaps.size };
}

/** The cutout of a segmentation: the fixes applied, the rim shrunk, feathered and made grey. Cheap next to {@link segment}. */
export function finish(
	rgba: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number,
	segmentation: Segmentation,
	settings: Pick<Settings, "shrink" | "feather" | "defringe" | "fixes">,
): Cutout {
	const size = width * height;
	let mask = withFixes(segmentation, width, height, settings.fixes);
	if (settings.shrink > 0) mask = eroded(mask, width, height, settings.shrink);

	const alpha = new Uint8Array(size);
	for (let i = 0; i < size; i++) alpha[i] = mask[i] ? 255 : 0;
	if (settings.feather > 0) {
		const soft = feathered(alpha, width, height, settings.feather);
		const reach = dilated(mask, width, height, 1);
		for (let i = 0; i < size; i++) {
			if (!reach[i]) {
				alpha[i] = 0;
			} else if (!isInterior(mask, width, height, i)) {
				alpha[i] = soft[i];
			}
		}
	}

	let rim: Uint8Array | null = null;
	if (settings.defringe > 0) {
		const inner = eroded(mask, width, height, settings.defringe);
		const outer = dilated(mask, width, height, 1);
		rim = new Uint8Array(size);
		for (let i = 0; i < size; i++) rim[i] = outer[i] && !inner[i] ? 1 : 0;
	}

	const pixels = new Uint8ClampedArray(size * 4);
	for (let i = 0, o = 0; i < size; i++, o += 4) {
		if (rim?.[i]) {
			const grey = luma(rgba, o);
			pixels[o] = grey;
			pixels[o + 1] = grey;
			pixels[o + 2] = grey;
		} else {
			pixels[o] = rgba[o];
			pixels[o + 1] = rgba[o + 1];
			pixels[o + 2] = rgba[o + 2];
		}
		pixels[o + 3] = Math.min(rgba[o + 3], alpha[i]);
	}

	return { mask, pixels, box: boxOf(alpha, width, height) };
}

/** The region a fix at this point would be about: the one there, or the nearest within reach of a point on an edge. `null` when there is none. */
export function regionAt(
	segmentation: Segmentation,
	width: number,
	height: number,
	x: number,
	y: number,
): { region: number; index: number } | null {
	if (x < 0 || y < 0 || x >= width || y >= height) return null;

	for (let reach = 0; reach <= FIX_REACH; reach++) {
		for (let dy = -reach; dy <= reach; dy++) {
			for (let dx = -reach; dx <= reach; dx++) {
				const nearX = x + dx;
				const nearY = y + dy;
				if (nearX < 0 || nearY < 0 || nearX >= width || nearY >= height) {
					continue;
				}
				const index = nearY * width + nearX;
				if (segmentation.regions[index]) {
					return { region: segmentation.regions[index], index };
				}
			}
		}
	}
	return null;
}

function withFixes(
	{ mask, regions }: Segmentation,
	width: number,
	height: number,
	fixes: Fix[],
) {
	const result = mask.slice();
	if (fixes.length === 0) return result;

	const added = new Set<number>();
	const removed = new Set<number>();
	for (const [x, y, isMap] of fixes) {
		const found = regionAt(
			{ mask, regions, gapsRemoved: 0 },
			width,
			height,
			Math.round(x),
			Math.round(y),
		);
		if (!found) continue;
		(isMap ? removed : added).delete(found.region);
		(isMap ? added : removed).add(found.region);
	}

	const size = width * height;
	const addedMask = new Uint8Array(size);
	const removedMask = new Uint8Array(size);
	for (let i = 0; i < size; i++) {
		const region = regions[i];
		if (!region) continue;
		if (removed.has(region)) removedMask[i] = 1;
		else if (added.has(region)) addedMask[i] = 1;
	}
	// a fixed region takes the thin edge pixels around it along
	const addedReach = dilated(addedMask, width, height, 2);
	const removedReach = dilated(removedMask, width, height, 2);
	for (let i = 0; i < size; i++) {
		if (addedMask[i] || (addedReach[i] && !regions[i])) result[i] = 1;
		if (removedMask[i] || (removedReach[i] && !regions[i] && !addedMask[i])) {
			result[i] = 0;
		}
	}
	if (removed.size === 0) return result;

	// what is left of the edge that was between a removed region and the backdrop: thin lines
	const nearRemoved = dilated(removedMask, width, height, LEFTOVER_REACH);
	const withoutThin = dilated(
		eroded(result, width, height, LEFTOVER_WIDTH),
		width,
		height,
		LEFTOVER_WIDTH,
	);
	for (let i = 0; i < size; i++) {
		if (nearRemoved[i] && !withoutThin[i] && !addedMask[i]) result[i] = 0;
	}
	return result;
}

/**
 * Takes out of the mask the edges that bound nothing: where the backdrop got around an edge (a
 * base wall fading out at its bottom, a sharp spot of the backdrop), a line of it is left with
 * backdrop on both sides. A narrow piece of the map goes when it isn't mostly white (a wall or a
 * post is), and any thin piece when it reaches far from the rest of the map.
 */
function dropStrayEdges(
	mask: Uint8Array,
	rgba: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number,
) {
	for (const { halfWidth, keepsWhite } of [
		{ halfWidth: STRAY_EDGE_WIDTH, keepsWhite: false },
		{ halfWidth: NARROW_EDGE_WIDTH, keepsWhite: true },
	]) {
		const size = width * height;
		const body = dilated(
			eroded(mask, width, height, halfWidth),
			width,
			height,
			halfWidth,
		);
		const thin = new Uint8Array(size);
		for (let i = 0; i < size; i++) thin[i] = mask[i] && !body[i] ? 1 : 0;

		const nearBody = dilated(body, width, height, WALL_REACH);
		const { labels, sizes } = labelled(thin, width, height);
		const white = new Int32Array(sizes.length);
		const reachesFar = new Uint8Array(sizes.length);
		for (let i = 0, o = 0; i < size; i++, o += 4) {
			if (!labels[i]) continue;
			if (Math.min(rgba[o], rgba[o + 1], rgba[o + 2]) >= WHITE_MIN) {
				white[labels[i]]++;
			}
			if (!nearBody[i]) reachesFar[labels[i]] = 1;
		}
		for (let i = 0; i < size; i++) {
			const piece = labels[i];
			if (!piece || sizes[piece] < STRAY_EDGE_MIN_AREA) continue;

			const isWall =
				keepsWhite && white[piece] >= sizes[piece] * WALL_WHITE_SHARE;
			if (reachesFar[piece] || (keepsWhite && !isWall)) mask[i] = 0;
		}
	}
}

/** The regions inside the map that are backdrop seen through a gap: big enough, wholly inside and of a bright backdrop colour. */
function gapRegions({
	rgba,
	mask,
	regions,
	sizes,
}: {
	rgba: Uint8ClampedArray | Uint8Array;
	mask: Uint8Array;
	regions: Int32Array;
	sizes: number[];
}) {
	const inMap = new Int32Array(sizes.length);
	const red = new Float64Array(sizes.length);
	const green = new Float64Array(sizes.length);
	const blue = new Float64Array(sizes.length);
	for (let i = 0, o = 0; i < regions.length; i++, o += 4) {
		const region = regions[i];
		if (!region || !mask[i]) continue;
		inMap[region]++;
		red[region] += rgba[o];
		green[region] += rgba[o + 1];
		blue[region] += rgba[o + 2];
	}

	const gaps = new Set<number>();
	for (let region = 1; region < sizes.length; region++) {
		const count = inMap[region];
		if (count < GAP_MIN_AREA || count < sizes[region] * 0.95) continue;

		const [hue, saturation, value] = hsvOf(
			red[region] / count,
			green[region] / count,
			blue[region] / count,
		);
		if (
			saturation > GAP_MIN_SATURATION &&
			value > GAP_MIN_VALUE &&
			isBackdropHue(hue)
		) {
			gaps.add(region);
		}
	}
	return gaps;
}

/** Grows the holes over the anti-aliased rim pixels around them that are still backdrop coloured. */
function growIntoRim({
	holes,
	rgba,
	mask,
	width,
	height,
}: {
	holes: Uint8Array;
	rgba: Uint8ClampedArray | Uint8Array;
	mask: Uint8Array;
	width: number;
	height: number;
}) {
	const size = width * height;
	const isBackdropLike = new Uint8Array(size);
	for (let i = 0, o = 0; i < size; i++, o += 4) {
		if (!mask[i]) continue;
		const [hue, saturation] = hsvOf(rgba[o], rgba[o + 1], rgba[o + 2]);
		isBackdropLike[i] = saturation > 40 && isBackdropHue(hue) ? 1 : 0;
	}
	for (let round = 0; round < 3; round++) {
		const grown = dilated(holes, width, height, 1);
		for (let i = 0; i < size; i++) {
			if (grown[i] && isBackdropLike[i]) holes[i] = 1;
		}
	}
}

/** Orange sand and sky blue, in degrees. */
function isBackdropHue(hue: number) {
	return (hue >= 10 && hue <= 50) || (hue >= 170 && hue <= 230);
}

function hsvOf(red: number, green: number, blue: number) {
	const max = Math.max(red, green, blue);
	const spread = max - Math.min(red, green, blue);
	let hue = 0;
	if (spread > 0) {
		if (max === red) {
			hue = 60 * (((green - blue) / spread) % 6);
		} else if (max === green) {
			hue = 60 * ((blue - red) / spread + 2);
		} else {
			hue = 60 * ((red - green) / spread + 4);
		}
		if (hue < 0) hue += 360;
	}
	return [hue, max === 0 ? 0 : (spread / max) * 255, max] as const;
}

function luma(rgba: Uint8ClampedArray | Uint8Array, offset: number) {
	return (
		0.299 * rgba[offset] + 0.587 * rgba[offset + 1] + 0.114 * rgba[offset + 2]
	);
}

function greyOf(rgba: Uint8ClampedArray | Uint8Array, size: number) {
	const grey = new Float32Array(size);
	for (let i = 0, o = 0; i < size; i++, o += 4) grey[i] = luma(rgba, o);
	return grey;
}

function blurred(source: Float32Array, width: number, height: number) {
	const rows = new Float32Array(width * height);
	const result = new Float32Array(width * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			let sum = 0;
			for (let tap = -2; tap <= 2; tap++) {
				const nearX = Math.min(width - 1, Math.max(0, x + tap));
				sum += BLUR_KERNEL[tap + 2] * source[y * width + nearX];
			}
			rows[y * width + x] = sum;
		}
	}
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			let sum = 0;
			for (let tap = -2; tap <= 2; tap++) {
				const nearY = Math.min(height - 1, Math.max(0, y + tap));
				sum += BLUR_KERNEL[tap + 2] * rows[nearY * width + x];
			}
			result[y * width + x] = sum;
		}
	}
	return result;
}

function sobel(grey: Float32Array, width: number, height: number) {
	const magnitude = new Float32Array(width * height);
	for (let y = 0; y < height; y++) {
		const above = Math.max(0, y - 1) * width;
		const row = y * width;
		const below = Math.min(height - 1, y + 1) * width;
		for (let x = 0; x < width; x++) {
			const left = Math.max(0, x - 1);
			const right = Math.min(width - 1, x + 1);
			const horizontal =
				grey[above + right] +
				2 * grey[row + right] +
				grey[below + right] -
				(grey[above + left] + 2 * grey[row + left] + grey[below + left]);
			const vertical =
				grey[below + left] +
				2 * grey[below + x] +
				grey[below + right] -
				(grey[above + left] + 2 * grey[above + x] + grey[above + right]);
			magnitude[row + x] = Math.sqrt(
				horizontal * horizontal + vertical * vertical,
			);
		}
	}
	return magnitude;
}

function exceeding(values: Float32Array, threshold: number) {
	const mask = new Uint8Array(values.length);
	for (let i = 0; i < values.length; i++)
		mask[i] = values[i] > threshold ? 1 : 0;
	return mask;
}

function inverted(mask: Uint8Array) {
	const result = new Uint8Array(mask.length);
	for (let i = 0; i < mask.length; i++) result[i] = mask[i] ? 0 : 1;
	return result;
}

/** Square dilation by `radius`, rows then columns, with sliding window counts. */
function dilated(
	mask: Uint8Array,
	width: number,
	height: number,
	radius: number,
) {
	if (radius <= 0) return mask.slice();

	const rows = new Uint8Array(width * height);
	const result = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) {
		const row = y * width;
		let count = 0;
		for (let x = 0; x <= Math.min(radius, width - 1); x++)
			count += mask[row + x];
		for (let x = 0; x < width; x++) {
			rows[row + x] = count > 0 ? 1 : 0;
			if (x + radius + 1 < width) count += mask[row + x + radius + 1];
			if (x - radius >= 0) count -= mask[row + x - radius];
		}
	}
	for (let x = 0; x < width; x++) {
		let count = 0;
		for (let y = 0; y <= Math.min(radius, height - 1); y++) {
			count += rows[y * width + x];
		}
		for (let y = 0; y < height; y++) {
			result[y * width + x] = count > 0 ? 1 : 0;
			if (y + radius + 1 < height) count += rows[(y + radius + 1) * width + x];
			if (y - radius >= 0) count -= rows[(y - radius) * width + x];
		}
	}
	return result;
}

/** Square erosion by `radius`, outside the image counting as empty. */
function eroded(
	mask: Uint8Array,
	width: number,
	height: number,
	radius: number,
) {
	if (radius <= 0) return mask.slice();

	const empty = inverted(mask);
	for (let x = 0; x < width; x++) {
		empty[x] = 1;
		empty[(height - 1) * width + x] = 1;
	}
	for (let y = 0; y < height; y++) {
		empty[y * width] = 1;
		empty[y * width + width - 1] = 1;
	}
	return inverted(dilated(empty, width, height, radius));
}

/** Every passable pixel the image's border reaches, 4-connected. */
function reachedFromBorder(
	passable: Uint8Array,
	width: number,
	height: number,
) {
	const size = width * height;
	const reached = new Uint8Array(size);
	const queue = new Int32Array(size);
	let head = 0;
	let tail = 0;
	const visit = (i: number) => {
		if (passable[i] && !reached[i]) {
			reached[i] = 1;
			queue[tail++] = i;
		}
	};
	for (let x = 0; x < width; x++) {
		visit(x);
		visit((height - 1) * width + x);
	}
	for (let y = 0; y < height; y++) {
		visit(y * width);
		visit(y * width + width - 1);
	}
	while (head < tail) {
		const i = queue[head++];
		const x = i % width;
		if (x > 0) visit(i - 1);
		if (x < width - 1) visit(i + 1);
		if (i >= width) visit(i - width);
		if (i < size - width) visit(i + width);
	}
	return reached;
}

/** The 4-connected parts of the mask: each pixel's part from 1 up (0 outside the mask) and the parts' sizes by label. */
function labelled(mask: Uint8Array, width: number, height: number) {
	const size = width * height;
	const labels = new Int32Array(size);
	const queue = new Int32Array(size);
	const sizes = [0];
	for (let start = 0; start < size; start++) {
		if (!mask[start] || labels[start]) continue;

		const label = sizes.length;
		let head = 0;
		let tail = 0;
		labels[start] = label;
		queue[tail++] = start;
		const visit = (i: number) => {
			if (mask[i] && !labels[i]) {
				labels[i] = label;
				queue[tail++] = i;
			}
		};
		while (head < tail) {
			const i = queue[head++];
			const x = i % width;
			if (x > 0) visit(i - 1);
			if (x < width - 1) visit(i + 1);
			if (i >= width) visit(i - width);
			if (i < size - width) visit(i + width);
		}
		sizes.push(tail);
	}
	return { labels, sizes };
}

function largestPart(mask: Uint8Array, width: number, height: number) {
	const { labels, sizes } = labelled(mask, width, height);
	let largest = 0;
	for (let label = 1; label < sizes.length; label++) {
		if (largest === 0 || sizes[label] > sizes[largest]) largest = label;
	}

	const result = new Uint8Array(width * height);
	if (largest === 0) return result;
	for (let i = 0; i < result.length; i++) {
		result[i] = labels[i] === largest ? 1 : 0;
	}
	return result;
}

function holesFilled(mask: Uint8Array, width: number, height: number) {
	return inverted(reachedFromBorder(inverted(mask), width, height));
}

/** Two passes of a box blur of `radius`, close to a Gaussian. */
function feathered(
	alpha: Uint8Array,
	width: number,
	height: number,
	radius: number,
) {
	const span = 2 * radius + 1;
	const pass = (source: Float32Array) => {
		const rows = new Float32Array(width * height);
		const result = new Float32Array(width * height);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				let sum = 0;
				for (let tap = -radius; tap <= radius; tap++) {
					sum += source[y * width + Math.min(width - 1, Math.max(0, x + tap))];
				}
				rows[y * width + x] = sum / span;
			}
		}
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				let sum = 0;
				for (let tap = -radius; tap <= radius; tap++) {
					sum += rows[Math.min(height - 1, Math.max(0, y + tap)) * width + x];
				}
				result[y * width + x] = sum / span;
			}
		}
		return result;
	};

	const soft = pass(pass(Float32Array.from(alpha)));
	const result = new Uint8Array(width * height);
	for (let i = 0; i < result.length; i++) result[i] = Math.round(soft[i]);
	return result;
}

/** Whether the pixel and the four next to it are all in the mask. */
function isInterior(
	mask: Uint8Array,
	width: number,
	height: number,
	i: number,
) {
	const x = i % width;
	return Boolean(
		mask[i] &&
			x > 0 &&
			x < width - 1 &&
			i >= width &&
			i < width * height - width &&
			mask[i - 1] &&
			mask[i + 1] &&
			mask[i - width] &&
			mask[i + width],
	);
}

function boxOf(alpha: Uint8Array, width: number, height: number) {
	let left = width;
	let top = height;
	let right = -1;
	let bottom = -1;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (!alpha[y * width + x]) continue;
			if (x < left) left = x;
			if (x > right) right = x;
			if (y < top) top = y;
			if (y > bottom) bottom = y;
		}
	}
	if (right < 0) return null;

	return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
