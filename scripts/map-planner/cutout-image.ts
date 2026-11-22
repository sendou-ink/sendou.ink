// The pixels of a map's cutout: its MINI render inside the outline (anti-
// aliased along it), transparent outside. The render's own edge pixels mix
// the map's colour with the backdrop's (a blue or white fringe once the
// backdrop is gone), so those are unmixed into the map's own colour: the
// backdrop's colour there is predicted from the backdrop outside, the map's
// read just inside.

import sharp from "sharp";
import type { Point } from "../../app/features/map-planner/core/PlanDocument";
import type { Box } from "../../app/features/map-planner/core/PlanGeometry";
import { boxBlur } from "./image-ops";

/** Pixels around the crop read too, so there is backdrop to predict its colour from. */
const MARGIN = 12;
/** Backdrop pixels this close to the outline aren't used to predict the backdrop. */
const BACKDROP_GAP = 3;
const BACKDROP_BLUR_RADIUS = 4;
/** Pixels this close to the outline are unmixed. */
const BORDER_STRIP = 3;
/** How far straight inwards from a border pixel the map's own colour is read. */
const MAP_DEPTH = 3.5;
/** Colour difference between the map and the backdrop under which a pixel's mix can't be read. */
const MIN_CONTRAST = 32;
/** Furthest a pixel's colour may be from the line between backdrop and map to count as their mix. */
const MAX_MIX_OFF_LINE = 32;
/** Share of map above which a pixel is left as it is. */
const PURE_MAP_SHARE = 0.97;
/** Share of map under which the unmixed colour isn't trusted and the map's colour near it is used. */
const MIN_UNMIX_SHARE = 0.6;
const MIN_BLUR_WEIGHT = 0.02;

/** RGBA pixels of the cutout of `crop`, a box of the render around `outline`. */
export async function cutoutPixels({
	render,
	outline,
	crop,
	renderSize,
}: {
	render: string | Buffer;
	outline: Point[][];
	crop: Box;
	renderSize: { width: number; height: number };
}) {
	const region: Box = {
		x: Math.max(0, crop.x - MARGIN),
		y: Math.max(0, crop.y - MARGIN),
		width: 0,
		height: 0,
	};
	region.width =
		Math.min(renderSize.width, crop.x + crop.width + MARGIN) - region.x;
	region.height =
		Math.min(renderSize.height, crop.y + crop.height + MARGIN) - region.y;
	const { width, height } = region;
	const size = width * height;

	const rgb = await sharp(render)
		.extract({ left: region.x, top: region.y, width, height })
		.removeAlpha()
		.raw()
		.toBuffer();
	const coverage = await sharp(Buffer.from(maskSvg(outline, region)))
		.ensureAlpha()
		.extractChannel(3)
		.raw()
		.toBuffer();

	const inside = new Uint8Array(size);
	const outside = new Uint8Array(size);
	for (let i = 0; i < size; i++) {
		inside[i] = coverage[i] === 255 ? 1 : 0;
		outside[i] = coverage[i] === 0 ? 1 : 0;
	}
	const backdrop = spreadColour(
		rgb,
		eroded(outside, width, height, BACKDROP_GAP),
		width,
		height,
		BACKDROP_BLUR_RADIUS,
		3,
	);
	const nearBorder = eroded(inside, width, height, BORDER_STRIP);
	const inward = inwardDirections(coverage, width, height);
	const mapColourAt = (i: number) => {
		const x = (i % width) + 0.5 + inward.x[i] * MAP_DEPTH;
		const y = Math.floor(i / width) + 0.5 + inward.y[i] * MAP_DEPTH;
		const px = Math.floor(x);
		const py = Math.floor(y);
		if (px < 0 || py < 0 || px >= width || py >= height) return null;
		if (coverage[py * width + px] < 255) return null;
		return bilinear(rgb, width, height, x, y);
	};

	const rgba = Buffer.alloc(size * 4);
	for (let i = 0; i < size; i++) {
		const colour = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
		const mix =
			coverage[i] > 0 && !nearBorder[i]
				? unmix(colour, backdrop.at(i), mapColourAt(i))
				: null;
		for (let channel = 0; channel < 3; channel++) {
			rgba[i * 4 + channel] = mix ? mix[channel] : colour[channel];
		}
		rgba[i * 4 + 3] = coverage[i];
	}

	return sharp(rgba, { raw: { width, height, channels: 4 } }).extract({
		left: crop.x - region.x,
		top: crop.y - region.y,
		width: crop.width,
		height: crop.height,
	});
}

/** The map's own colour of a pixel mixing it with the backdrop, `null` when it isn't such a mix. */
function unmix(
	colour: number[],
	backdrop: number[] | null,
	map: number[] | null,
): number[] | null {
	if (!backdrop || !map) return null;

	const towardsMap = map.map((value, channel) => value - backdrop[channel]);
	const lengthSquared = towardsMap.reduce((sum, value) => sum + value ** 2, 0);
	if (lengthSquared < MIN_CONTRAST ** 2) return null;

	const share =
		colour.reduce(
			(sum, value, channel) =>
				sum + (value - backdrop[channel]) * towardsMap[channel],
			0,
		) / lengthSquared;
	if (share >= PURE_MAP_SHARE) return null;

	const offLine = Math.sqrt(
		colour.reduce(
			(sum, value, channel) =>
				sum + (value - backdrop[channel] - share * towardsMap[channel]) ** 2,
			0,
		),
	);
	if (offLine > MAX_MIX_OFF_LINE) return null;

	if (share < MIN_UNMIX_SHARE) return map.map(Math.round);

	return colour.map((value, channel) =>
		Math.round(
			Math.min(
				Math.max((value - (1 - share) * backdrop[channel]) / share, 0),
				255,
			),
		),
	);
}

/** The colour of the `source` pixels spread over their surroundings by repeated box blurs. */
function spreadColour(
	rgb: Buffer,
	source: Uint8Array,
	width: number,
	height: number,
	radius: number,
	passes: number,
) {
	const weight = Float32Array.from(source);
	const sums = [0, 1, 2].map((channel) =>
		Float32Array.from(source, (value, i) => (value ? rgb[i * 3 + channel] : 0)),
	);
	for (const values of [weight, ...sums]) {
		for (let pass = 0; pass < passes; pass++) {
			boxBlur(values, width, height, radius);
		}
	}

	return {
		at: (i: number) =>
			weight[i] < MIN_BLUR_WEIGHT
				? null
				: sums.map((channel) => channel[i] / weight[i]),
	};
}

/** For every pixel, the unit direction in which the coverage grows, i.e. into the map. */
function inwardDirections(coverage: Buffer, width: number, height: number) {
	const smooth = Float32Array.from(coverage);
	for (let pass = 0; pass < 2; pass++) boxBlur(smooth, width, height, 2);
	const x = new Float32Array(smooth.length);
	const y = new Float32Array(smooth.length);
	for (let py = 1; py < height - 1; py++) {
		for (let px = 1; px < width - 1; px++) {
			const i = py * width + px;
			const dx = smooth[i + 1] - smooth[i - 1];
			const dy = smooth[i + width] - smooth[i - width];
			const length = Math.hypot(dx, dy);
			if (length > 0) {
				x[i] = dx / length;
				y[i] = dy / length;
			}
		}
	}
	return { x, y };
}

/** The colour at a point between pixel centres, read from the four pixels around it. */
function bilinear(
	rgb: Buffer,
	width: number,
	height: number,
	x: number,
	y: number,
) {
	const fx = Math.min(Math.max(x - 0.5, 0), width - 1);
	const fy = Math.min(Math.max(y - 0.5, 0), height - 1);
	const x0 = Math.floor(fx);
	const y0 = Math.floor(fy);
	const x1 = Math.min(x0 + 1, width - 1);
	const y1 = Math.min(y0 + 1, height - 1);
	const tx = fx - x0;
	const ty = fy - y0;
	const at = (px: number, py: number, channel: number) =>
		rgb[(py * width + px) * 3 + channel];

	return [0, 1, 2].map(
		(channel) =>
			(at(x0, y0, channel) * (1 - tx) + at(x1, y0, channel) * tx) * (1 - ty) +
			(at(x0, y1, channel) * (1 - tx) + at(x1, y1, channel) * tx) * ty,
	);
}

function maskSvg(outline: Point[][], region: Box) {
	const path = outline
		.map((polygon) => `M${polygon.map(([x, y]) => `${x} ${y}`).join(" L")} Z`)
		.join(" ");

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${region.width}" height="${region.height}"><path fill="white" fill-rule="evenodd" transform="translate(${-region.x} ${-region.y})" d="${path}"/></svg>`;
}

/** The mask shrunk by `radius` (a square), outside the image counting as not in it. */
function eroded(
	mask: Uint8Array,
	width: number,
	height: number,
	radius: number,
) {
	const pass = (
		source: Uint8Array,
		length: number,
		lines: number,
		lineStride: number,
		alongStride: number,
	) => {
		const result = new Uint8Array(source.length);
		for (let line = 0; line < lines; line++) {
			let missing = 0;
			const isMissing = (along: number) =>
				along < 0 ||
				along >= length ||
				!source[line * lineStride + along * alongStride]
					? 1
					: 0;
			for (let along = -radius; along <= radius; along++) {
				missing += isMissing(along);
			}
			for (let along = 0; along < length; along++) {
				result[line * lineStride + along * alongStride] = missing ? 0 : 1;
				missing += isMissing(along + radius + 1) - isMissing(along - radius);
			}
		}
		return result;
	};

	return pass(pass(mask, width, height, width, 1), height, width, 1, width);
}
