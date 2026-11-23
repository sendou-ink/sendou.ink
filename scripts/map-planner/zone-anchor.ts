// The anchor icon the SZ renders draw on every zone: where each zone's anchor
// is and how big (matched with one copy cut out of a render), and the
// planner's own icon built from all of them (it draws it over the render's,
// in the zone owner's colour).

import * as R from "remeda";
import sharp from "sharp";
import type { Point } from "../../app/features/map-planner/core/PlanDocument";
import { isInPolygon } from "../../app/features/map-planner/core/PlanGeometry";
import type * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import { boxBlur } from "./image-ops";
import { fillEnclosed, patches, type RawImage } from "./outline-detection";

/** Where the copy is cut from: an anchor on plain hatching, the box around it in render pixels. */
const TEMPLATE_SOURCE = {
	key: "7-SZ-low-tide",
	box: { left: 935, top: 548, width: 52, height: 62 },
	/** The pedestal behind the anchor's ring, on both sides, in box pixels, left out. */
	cuts: [
		[
			[0, 0],
			[26, 0],
			[26, 9],
			[16, 13],
			[16, 21.5],
			[0, 21.5],
		],
		[
			[33.5, 0],
			[52, 0],
			[52, 21.5],
			[41.5, 21.5],
			[41.5, 23.5],
			[33.5, 23.5],
		],
	] as Point[][],
} as const;

/** A pixel at least this colourful is the hatching around the anchor, the anchor itself is black and white. */
const MAX_ANCHOR_CHROMA = 40;
/** Anchors are searched this far around their zone, in render pixels. */
const SEARCH_MARGIN = 30;
/** Sizes searched, as factors of the copy's. */
const SEARCH_SCALES = { min: 0.7, max: 1.5, step: 0.05 };
/** The planner's icon, 8 times the copy's size so it stays sharp drawn down, with a margin. */
const ICON_SIZE = { width: 416, height: 496 } as const;
/** The icon's box is the copy's grown by this factor, so the anchor doesn't touch its edges. */
const ICON_MARGIN = 1.12;
/** A pixel of the icon is the anchor's where at least this share of the renders shows it. */
const MIN_ICON_SHARE = 0.93;
/** Rounds of lining every anchor up with the icon and building it again. */
const ALIGN_ROUNDS = 2;
/** The icon pixels compared when lining an anchor up are this many apart. */
const ALIGN_STRIDE = 8;
const ALIGN_SEARCH = {
	offsets: [
		-1.5, -1.25, -1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1, 1.25, 1.5,
	],
	scales: [0.96, 0.97, 0.98, 0.99, 1, 1.01, 1.02, 1.03, 1.04],
} as const;
/** Unsharp mask of the icon's grey levels, its blur radius in icon pixels. */
const SHARPEN = { radius: 10, amount: 1.2 } as const;
/** The icon's grey levels stretched so these become black and white, the shading in between kept. */
const LEVELS = { black: 120, white: 220 } as const;
/** A pixel of the icon this light is the anchor's body, the outline is drawn around it. */
const BODY_MIN_GREY = 150;
/** Blur radius evening out the body's edge before the outline is drawn around it, in icon pixels. */
const BODY_SMOOTHING = 4;
/** Parts of the body smaller than this, in icon pixels, are specks. */
const MIN_BODY_PART = 400;
/** Width of the outline around the body in icon pixels (a render pixel is 8), wide enough to cover the render's anchor. */
const OUTLINE_WIDTH = 18;
/** Positions are first tried this many pixels apart, then around the best one pixel by pixel. */
const COARSE_STRIDE = 2;

/** The copy of the anchor: grey levels and whether each pixel is the anchor's. */
export interface AnchorTemplate {
	width: number;
	height: number;
	grey: Float32Array;
	mask: Uint8Array;
}

/** The anchor cut out of {@link TEMPLATE_SOURCE}'s render. */
export function anchorTemplate(render: RawImage): AnchorTemplate {
	const { left, top, width, height } = TEMPLATE_SOURCE.box;
	const grey = new Float32Array(width * height);
	const mask = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const o = ((top + y) * render.width + left + x) * render.channels;
			const [r, g, b] = [
				render.data[o],
				render.data[o + 1],
				render.data[o + 2],
			];
			const i = y * width + x;
			grey[i] = (r + g + b) / 3;
			mask[i] =
				Math.max(r, g, b) - Math.min(r, g, b) < MAX_ANCHOR_CHROMA &&
				!TEMPLATE_SOURCE.cuts.some((cut) =>
					isInPolygon([x + 0.5, y + 0.5], cut),
				)
					? 1
					: 0;
		}
	}
	return { width, height, grey, mask: largestPart(mask, width, height) };
}

/** Key of the map whose render the copy is cut from. */
export const ANCHOR_TEMPLATE_KEY: PlanMap.MapKey = TEMPLATE_SOURCE.key;

/** One anchor of a render, see {@link anchorIcon}. */
export interface AnchorSample {
	render: RawImage;
	/** Centre and height of the icon's box in render pixels, see {@link findAnchor}. */
	anchor: Anchor;
}

/** Centre and height of an anchor icon's box in render pixels. */
export type Anchor = [x: number, y: number, height: number];

/**
 * The planner's anchor icon, built from every anchor of the SZ renders: each one is the same
 * icon at a slightly different size and sub-pixel offset, so lined up precisely their median
 * is sharper than any one of them, and the pedestal some stand on is outvoted. Returns the icon
 * as a PNG ({@link ICON_SIZE}, grey levels kept, transparent around) and each sample's anchor
 * as lined up, its box grown by {@link ICON_MARGIN} to the icon's.
 */
export async function anchorIcon(samples: AnchorSample[]) {
	const anchors = samples.map(
		({ anchor: [x, y, height] }): Anchor => [x, y, height * ICON_MARGIN],
	);
	let icon = medianIcon(samples, anchors);
	for (let round = 0; round < ALIGN_ROUNDS; round++) {
		for (const [index, sample] of samples.entries()) {
			anchors[index] = alignedAnchor(sample.render, anchors[index], icon);
		}
		icon = medianIcon(samples, anchors);
	}

	return { png: await iconPng(icon), anchors };
}

interface MedianIcon {
	/** Median grey of the samples showing the anchor at each icon pixel. */
	greys: Float32Array;
	/** Share of the samples showing the anchor there (black and white, not the coloured hatching). */
	shares: Float32Array;
}

function medianIcon(samples: AnchorSample[], anchors: Anchor[]): MedianIcon {
	const { width, height } = ICON_SIZE;
	const greys = new Float32Array(width * height);
	const shares = new Float32Array(width * height);
	const values: number[] = [];
	for (let v = 0; v < height; v++) {
		for (let u = 0; u < width; u++) {
			values.length = 0;
			for (const [index, { render }] of samples.entries()) {
				const [r, g, b] = colourAt(render, iconToRender(anchors[index], u, v));
				if (Math.max(r, g, b) - Math.min(r, g, b) < MAX_ANCHOR_CHROMA) {
					values.push((r + g + b) / 3);
				}
			}
			const i = v * width + u;
			shares[i] = values.length / samples.length;
			values.sort((a, b) => a - b);
			greys[i] = values.length > 0 ? values[Math.floor(values.length / 2)] : 0;
		}
	}
	return { greys, shares };
}

/** The anchor moved and scaled a little to where the render matches the icon best (normalized cross-correlation). */
function alignedAnchor(
	render: RawImage,
	[x, y, height]: Anchor,
	icon: MedianIcon,
): Anchor {
	const { width, height: iconHeight } = ICON_SIZE;
	const points: Array<[u: number, v: number, centred: number]> = [];
	for (let v = ALIGN_STRIDE / 2; v < iconHeight; v += ALIGN_STRIDE) {
		for (let u = ALIGN_STRIDE / 2; u < width; u += ALIGN_STRIDE) {
			const i = v * width + u;
			if (icon.shares[i] >= MIN_ICON_SHARE) points.push([u, v, icon.greys[i]]);
		}
	}
	const mean =
		points.reduce((sum, [, , grey]) => sum + grey, 0) / points.length;
	for (const point of points) point[2] -= mean;
	const deviation = Math.sqrt(
		points.reduce((sum, [, , centred]) => sum + centred * centred, 0),
	);

	let best = {
		score: Number.NEGATIVE_INFINITY,
		anchor: [x, y, height] as Anchor,
	};
	for (const scale of ALIGN_SEARCH.scales) {
		for (const dy of ALIGN_SEARCH.offsets) {
			for (const dx of ALIGN_SEARCH.offsets) {
				const candidate: Anchor = [x + dx, y + dy, height * scale];
				let sum = 0;
				let sumSquares = 0;
				let product = 0;
				for (const [u, v, centred] of points) {
					const [r, g, b] = colourAt(render, iconToRender(candidate, u, v));
					const grey = (r + g + b) / 3;
					sum += grey;
					sumSquares += grey * grey;
					product += grey * centred;
				}
				const renderDeviation = Math.sqrt(
					sumSquares - (sum * sum) / points.length,
				);
				const score = product / (renderDeviation * deviation);
				if (score > best.score) best = { score, anchor: candidate };
			}
		}
	}
	return best.anchor;
}

/**
 * The median icon as a PNG: its light body (edge smoothed, specks dropped, holes filled) in the
 * median's own grey levels sharpened, so the inside keeps its detail, inside an outline of one
 * width all round, drawn from the body's edge so it doesn't follow the renders' blur.
 */
function iconPng({ greys, shares }: MedianIcon) {
	const { width, height } = ICON_SIZE;
	const blurred = Float32Array.from(greys);
	boxBlur(blurred, width, height, SHARPEN.radius);
	boxBlur(blurred, width, height, SHARPEN.radius);

	const bodyField = Float32Array.from(greys, (grey, i) =>
		shares[i] >= MIN_ICON_SHARE && grey >= BODY_MIN_GREY ? 1 : 0,
	);
	boxBlur(bodyField, width, height, BODY_SMOOTHING);
	boxBlur(bodyField, width, height, BODY_SMOOTHING);
	const body = fillEnclosed(
		withoutSpecks(
			Uint8Array.from(bodyField, (value) => (value >= 0.5 ? 1 : 0)),
			width,
			height,
		),
		{ width, height },
	);
	const outside = distanceTo(body, width, height);
	const inside = distanceTo(
		body.map((value) => 1 - value),
		width,
		height,
	);

	const pixels = Buffer.alloc(width * height * 4);
	for (let i = 0; i < width * height; i++) {
		const signedDistance = outside[i] > 0 ? outside[i] : -inside[i];
		const bodyCoverage = R.clamp(0.5 - signedDistance, { min: 0, max: 1 });
		const sharpened = greys[i] + SHARPEN.amount * (greys[i] - blurred[i]);
		const level = R.clamp(
			(sharpened - LEVELS.black) / (LEVELS.white - LEVELS.black),
			{ min: 0, max: 1 },
		);
		const value = Math.round(level * bodyCoverage * 255);
		pixels[i * 4] = value;
		pixels[i * 4 + 1] = value;
		pixels[i * 4 + 2] = value;
		pixels[i * 4 + 3] = Math.round(
			R.clamp(OUTLINE_WIDTH + 0.5 - signedDistance, { min: 0, max: 1 }) * 255,
		);
	}
	return sharp(pixels, { raw: { width, height, channels: 4 } })
		.png()
		.toBuffer();
}

/** Euclidean distance of every pixel to the nearest one of the mask (0 on it), Felzenszwalb–Huttenlocher. */
function distanceTo(mask: Uint8Array, width: number, height: number) {
	const squared = Float64Array.from(mask, (value) =>
		value ? 0 : Number.MAX_VALUE,
	);
	const pass = (
		length: number,
		lines: number,
		lineStride: number,
		step: number,
	) => {
		const line = new Float64Array(length);
		for (let lineIndex = 0; lineIndex < lines; lineIndex++) {
			for (let along = 0; along < length; along++) {
				line[along] = squared[lineIndex * lineStride + along * step];
			}
			const result = squaredDistances1d(line);
			for (let along = 0; along < length; along++) {
				squared[lineIndex * lineStride + along * step] = result[along];
			}
		}
	};
	pass(height, width, 1, width);
	pass(width, height, width, 1);
	return Float32Array.from(squared, Math.sqrt);
}

/** The lower envelope of parabolas rooted at each sample: squared distance along one line. */
function squaredDistances1d(values: Float64Array) {
	const length = values.length;
	const result = new Float64Array(length);
	const roots = new Int32Array(length);
	const bounds = new Float64Array(length + 1);
	let count = 0;
	roots[0] = 0;
	bounds[0] = Number.NEGATIVE_INFINITY;
	bounds[1] = Number.POSITIVE_INFINITY;
	for (let q = 1; q < length; q++) {
		if (values[q] === Number.MAX_VALUE) continue;
		let crossing: number;
		while (true) {
			const r = roots[count];
			crossing =
				values[r] === Number.MAX_VALUE
					? Number.NEGATIVE_INFINITY
					: (values[q] + q * q - (values[r] + r * r)) / (2 * q - 2 * r);
			if (crossing > bounds[count] || count === 0) break;
			count--;
		}
		if (values[roots[count]] === Number.MAX_VALUE) {
			roots[count] = q;
			bounds[count] = Number.NEGATIVE_INFINITY;
			bounds[count + 1] = Number.POSITIVE_INFINITY;
			continue;
		}
		count++;
		roots[count] = q;
		bounds[count] = crossing;
		bounds[count + 1] = Number.POSITIVE_INFINITY;
	}
	let k = 0;
	for (let q = 0; q < length; q++) {
		while (bounds[k + 1] < q) k++;
		const r = roots[k];
		result[q] =
			values[r] === Number.MAX_VALUE
				? Number.MAX_VALUE
				: (q - r) ** 2 + values[r];
	}
	return result;
}

/** The mask without parts smaller than {@link MIN_BODY_PART} pixels. */
function withoutSpecks(mask: Uint8Array, width: number, height: number) {
	const result = new Uint8Array(mask.length);
	for (const part of patches(mask, width, height)) {
		if (part.length < MIN_BODY_PART) continue;
		for (const i of part) result[i] = 1;
	}
	return result;
}

/** The render point under a pixel of the icon drawn over the anchor's box. */
function iconToRender([x, y, height]: Anchor, u: number, v: number): Point {
	const width = height * (ICON_SIZE.width / ICON_SIZE.height);
	return [
		x - width / 2 + ((u + 0.5) / ICON_SIZE.width) * width,
		y - height / 2 + ((v + 0.5) / ICON_SIZE.height) * height,
	];
}

/** The render's colour at a point between pixels, bilinear. */
function colourAt(render: RawImage, [x, y]: Point): [number, number, number] {
	const left = Math.floor(x - 0.5);
	const top = Math.floor(y - 0.5);
	const fx = x - 0.5 - left;
	const fy = y - 0.5 - top;
	const colour: [number, number, number] = [0, 0, 0];
	for (const [dx, dy, weight] of [
		[0, 0, (1 - fx) * (1 - fy)],
		[1, 0, fx * (1 - fy)],
		[0, 1, (1 - fx) * fy],
		[1, 1, fx * fy],
	] as const) {
		const px = Math.min(Math.max(left + dx, 0), render.width - 1);
		const py = Math.min(Math.max(top + dy, 0), render.height - 1);
		const o = (py * render.width + px) * render.channels;
		for (let channel = 0; channel < 3; channel++) {
			colour[channel] += render.data[o + channel] * weight;
		}
	}
	return colour;
}

/** Only the biggest 8-connected part of the mask, dropping specks. */
function largestPart(mask: Uint8Array, width: number, height: number) {
	const labels = new Int32Array(mask.length).fill(-1);
	const sizes: number[] = [];
	for (let first = 0; first < mask.length; first++) {
		if (!mask[first] || labels[first] !== -1) continue;

		const label = sizes.length;
		let size = 0;
		const stack = [first];
		labels[first] = label;
		while (stack.length > 0) {
			const i = stack.pop()!;
			size++;
			const x = i % width;
			const y = Math.floor(i / width);
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					const nx = x + dx;
					const ny = y + dy;
					if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

					const next = ny * width + nx;
					if (mask[next] && labels[next] === -1) {
						labels[next] = label;
						stack.push(next);
					}
				}
			}
		}
		sizes.push(size);
	}

	const biggest = sizes.indexOf(Math.max(...sizes));
	return Uint8Array.from(labels, (label) => (label === biggest ? 1 : 0));
}

/**
 * The anchor of a zone: centre and height in render pixels, where the copy scaled matches the
 * render best (normalized cross-correlation over the copy's own pixels).
 */
export function findAnchor(
	render: RawImage,
	template: AnchorTemplate,
	zone: Point[],
): Anchor {
	const greyAt = (x: number, y: number) => {
		const o = (y * render.width + x) * render.channels;
		return (render.data[o] + render.data[o + 1] + render.data[o + 2]) / 3;
	};
	const xs = zone.map(([x]) => x);
	const ys = zone.map(([, y]) => y);
	const area = {
		left: Math.max(0, Math.floor(Math.min(...xs)) - SEARCH_MARGIN),
		top: Math.max(0, Math.floor(Math.min(...ys)) - SEARCH_MARGIN),
		right: Math.min(render.width, Math.ceil(Math.max(...xs)) + SEARCH_MARGIN),
		bottom: Math.min(render.height, Math.ceil(Math.max(...ys)) + SEARCH_MARGIN),
	};

	let best = { score: Number.NEGATIVE_INFINITY, left: 0, top: 0, scale: 1 };
	const tryAt = (
		scaled: ReturnType<typeof scaledTemplate>,
		scale: number,
		left: number,
		top: number,
	) => {
		if (
			left < area.left ||
			top < area.top ||
			left + scaled.width > area.right ||
			top + scaled.height > area.bottom
		) {
			return;
		}

		const score = correlation(scaled, (dx, dy) => greyAt(left + dx, top + dy));
		if (score > best.score) best = { score, left, top, scale };
	};

	for (
		let scale = SEARCH_SCALES.min;
		scale <= SEARCH_SCALES.max + 1e-9;
		scale += SEARCH_SCALES.step
	) {
		const scaled = scaledTemplate(template, scale);
		for (let top = area.top; top < area.bottom; top += COARSE_STRIDE) {
			for (let left = area.left; left < area.right; left += COARSE_STRIDE) {
				tryAt(scaled, scale, left, top);
			}
		}
	}

	const coarse = best;
	for (const scale of [
		coarse.scale - SEARCH_SCALES.step / 2,
		coarse.scale,
		coarse.scale + SEARCH_SCALES.step / 2,
	]) {
		const scaled = scaledTemplate(template, scale);
		for (let dy = -COARSE_STRIDE; dy <= COARSE_STRIDE; dy++) {
			for (let dx = -COARSE_STRIDE; dx <= COARSE_STRIDE; dx++) {
				tryAt(scaled, scale, coarse.left + dx, coarse.top + dy);
			}
		}
	}

	const found = scaledTemplate(template, best.scale);
	return [
		best.left + found.width / 2,
		best.top + found.height / 2,
		found.height,
	];
}

/** Normalized cross-correlation of the scaled copy's pixels with the image's under them. */
function correlation(
	scaled: ReturnType<typeof scaledTemplate>,
	greyAt: (dx: number, dy: number) => number,
) {
	let sum = 0;
	let sumSquares = 0;
	let product = 0;
	for (const [index, [dx, dy]] of scaled.offsets.entries()) {
		const value = greyAt(dx, dy);
		sum += value;
		sumSquares += value * value;
		product += value * scaled.centred[index];
	}
	const count = scaled.offsets.length;
	const imageDeviation = Math.sqrt(sumSquares - (sum * sum) / count);
	if (imageDeviation === 0) return Number.NEGATIVE_INFINITY;

	return product / (imageDeviation * scaled.deviation);
}

/** The copy's anchor pixels at a scale (nearest neighbour), as offsets from the scaled box's corner. */
function scaledTemplate(template: AnchorTemplate, scale: number) {
	const width = Math.round(template.width * scale);
	const height = Math.round(template.height * scale);
	const offsets: Point[] = [];
	const values: number[] = [];
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const sourceX = Math.min(template.width - 1, Math.floor(x / scale));
			const sourceY = Math.min(template.height - 1, Math.floor(y / scale));
			const i = sourceY * template.width + sourceX;
			if (!template.mask[i]) continue;

			offsets.push([x, y]);
			values.push(template.grey[i]);
		}
	}
	const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
	const centred = values.map((value) => value - mean);
	const deviation = Math.sqrt(
		centred.reduce((sum, value) => sum + value * value, 0),
	);
	return { width, height, offsets, centred, deviation };
}
