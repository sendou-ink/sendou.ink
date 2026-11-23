// Finds the map in a MINI render, which is drawn sharp over a blurred
// backdrop. A rough shape first: pixels with a strong Laplacian are the
// render's edges, closed into a solid shape. Then its border is refined: the
// backdrop is so blurred that its colour near the map can be predicted from
// the backdrop around it, so a pixel near the border matching the prediction
// is backdrop and one that doesn't is map, and a graph cut settles the border
// pixels at the cheapest boundary. The anti-aliased border pixels then place
// the edge between pixels (marching squares on the share of map each shows),
// and the straight runs of that line are snapped onto the render's edges
// (line-snapping.ts), which gives the outline in render coordinates.

import * as ColourModels from "./colour-models";
import { boxBlur, neighboursOf } from "./image-ops";
import { snapToEdges } from "./line-snapping";
import { FlowGraph } from "./min-cut";

type Params = typeof DEFAULT_PARAMS;

/**
 * The line snapping reads how unlike the backdrop a point is. It is given how much better the map's
 * palette fits it than the backdrop does, shifted so that a point fitting both equally counts as
 * this unlike the backdrop.
 */
const SNAP_EVIDENCE_OFFSET = 20;

/** The map's palette is learned from its pixels up to this many {@link DEFAULT_PARAMS.cutReach} inside the border. */
const PALETTE_DEPTH = 4;

/** Largest colour step (of R, G, B) between neighbours within a hole's opening, the backdrop being smooth. */
const HOLE_MAX_COLOUR_STEP = 6;
/** How far a see-through hole may grow over its blurred rim, in pixels. */
const HOLE_RIM_GROWTH = 4;

/** Loops of the sub-pixel line shorter than this many points are specks, not part of the outline. */
const MIN_LOOP_POINTS = 24;

/** How far an outline may go past its bound, see {@link detectOutline}. */
const BOUND_SLACK = 6;

const DEFAULT_PARAMS = {
	/** Largest |Laplacian| of any colour channel above which a pixel is a sharp edge, the blurred backdrop staying under ~18. */
	edgeThreshold: 24,
	/** RGB spread under which a pixel is grey like the map, the backdrop being mostly coloured. */
	greyMaxSpread: 16,
	/** Grey pixels this close to an edge count as map, e.g. a wall's smooth side face. */
	greyNearEdge: 12,
	/** Edges are grown by this before filling, closing gaps in the map's border, and the shape shrunk back by it after. */
	closingRadius: 6,
	/** Strips narrower than twice this are cut off the shape, e.g. a thin spur into a sharp backdrop stroke. */
	openingRadius: 2,
	/** Refinement rounds, each moving the border by up to {@link DEFAULT_PARAMS.refineReach}. */
	refineRounds: 4,
	/** How far from the border pixels are classified again in a refinement round. */
	refineReach: 12,
	/** Backdrop pixels this close to the shape aren't used to predict the backdrop, being maybe map. */
	backdropGap: 2,
	/** Radius of the box blurs (three in a row) spreading the backdrop's colour over the border. */
	backdropBlurRadius: 3,
	/** Share of the blur's weight that must come from backdrop pixels for a prediction to count. */
	minBackdropWeight: 0.04,
	/** RGB distance from the predicted backdrop above which a pixel is map. */
	backdropDistance: 22,
	/** Largest see-through hole, in pixels: one spreading further leaks into the map. */
	holeMaxArea: 20_000,
	/** Strips narrower than twice this are cut off the final shape, e.g. a spur along a sharp backdrop stroke. */
	spurRadius: 3,
	/** RGB spread above which a smooth pixel at the border is backdrop: the map is grey, its colourful bits inside. */
	colourfulMinSpread: 40,
	/** How close to the shape's border a colourful patch must come to be backdrop, past a faint line of the render. */
	colourfulBorderReach: 4,
	/** Colourful smooth patches smaller than this many pixels are kept, e.g. a bit of an objective icon. */
	colourfulMinArea: 200,
	/** How far from the refined border the graph cut may move it, also the gap to the pixels the colour models learn from. */
	cutReach: 14,
	/** Cost of cutting between two pixels of the same colour, per pixel of boundary. */
	cutSmoothness: 1,
	/** Colour step (largest of R, G, B) at which cutting gets cheap, compression noise staying under it. */
	cutStepScale: 5,
	/** Cost per pixel of boundary whatever the colours, so a straight boundary beats a zigzag. */
	cutLength: 0.05,
	/** Weight of the colour models' fit against the boundary's cost. */
	cutRegion: 0.25,
	/** Colour noise of the render (RGB distance), the scale a colour model's misfit is judged at. */
	cutColourNoise: 10,
	/** |Laplacian| of a detail of the render, above the backdrop's compression noise (up to ~40). */
	cutDetailThreshold: 48,
	/** Pixels this far outside the shape, with no detail this close, are surely backdrop, see `cutBorder`. */
	sureBackdropGap: 3,
	/** |Laplacian| of a detail that makes a pixel near it not surely backdrop, low enough for a wall's faint rivets. */
	sureBackdropEdgeThreshold: 10,
	/** A band pixel this far from any detail is blurred, i.e. backdrop-like. */
	cutDetailReach: 7,
	/** How much a blurred pixel being map costs, as the colour misfit it counts as. */
	cutBlurredMisfit: 30,
	/** Misfits beyond this RGB distance cost no more, so one odd pixel can't dominate. */
	cutMaxDistance: 40,
	/** Colour difference between the map and the backdrop under which a border pixel's mix isn't read. */
	mixMinContrast: 24,
	/** How far the runs split off the sub-pixel line for snapping may stray from it. */
	runTolerance: 2.5,
	/** How far the final outline may stray from the snapped runs, dropping corners on a straight line. */
	finalTolerance: 0.3,
};

type Point = [x: number, y: number];

/** An image as raw pixels, `channels` bytes each, row by row. */
export interface RawImage {
	width: number;
	height: number;
	channels: number;
	data: Uint8Array;
}

/** The stages of the detection, in order, as {@link detectOutline}'s `onStage` gets them. */
export const DETECTION_STAGES = [
	"rough",
	"refined",
	"cut",
	"without colourful border",
	"final",
] as const;

/** The map's shape after a stage of the detection, 1 for its pixels, for tracing where a pixel went wrong. */
export type StageListener = (
	stage: (typeof DETECTION_STAGES)[number],
	shape: Uint8Array,
) => void;

/**
 * The outline of the map in a MINI render: its biggest part, other parts being backdrop specks or
 * a title. `bound` (a mask, 1 inside) keeps it within a few pixels of another render's map, for a
 * render whose backdrop has something sharp touching the map.
 */
export function detectOutline(
	image: RawImage,
	{
		bound,
		holes = [],
		onStage,
		...overrides
	}: Partial<Params> & {
		bound?: Uint8Array;
		/** A point in each gap of the map the backdrop shows through, see {@link withoutHoles}. */
		holes?: Point[];
		onStage?: StageListener;
	} = {},
): Point[][] {
	const params = { ...DEFAULT_PARAMS, ...overrides };
	const { width, height } = image;
	const detected = detectShape(image, params, onStage);
	let shape = withoutColourfulBorder(detected.shape, image, params);
	onStage?.("without colourful border", shape);
	if (bound) {
		const nearBound = morph(bound, width, height, 1, BOUND_SLACK);
		shape = shape.map((value, i) => value & nearBound[i]);
	}
	const filled = biggestPart(
		fillEnclosed(
			opened(smoothed(shape, width, height), width, height, params.spurRadius),
			image,
		),
		width,
		height,
	);
	if (!filled) return [];
	const part = {
		mask: withoutHoles(image, filled.mask, holes, params),
	};
	onStage?.("final", part.mask);

	const field = coverage(image, part.mask, params);
	const loops = isoContours(field, width, height, 0.5);
	if (loops.length === 0) return [];

	const pixelAt = ([x, y]: Point) => {
		const px = Math.min(Math.max(Math.floor(x), 0), width - 1);
		const py = Math.min(Math.max(Math.floor(y), 0), height - 1);
		return py * width + px;
	};
	const { models } = detected;
	const snapOptions: Parameters<typeof snapToEdges>[1] = {
		backdropDistance: (point) => {
			const i = pixelAt(point);
			const backdropDistance = models.backdropDistance(i);
			if (backdropDistance === null) return params.mixMinContrast * 2;

			return Math.max(
				0,
				SNAP_EVIDENCE_OFFSET + backdropDistance - models.mapDistance(i),
			);
		},
		isInside: (point) => part.mask[pixelAt(point)] === 1,
	};
	return loops
		.map((loop) =>
			simplifyClosed(
				snapToEdges(simplifyClosed(loop, params.runTolerance), snapOptions),
				params.finalTolerance,
			),
		)
		.filter((polygon) => polygon.length >= 3);
}

/**
 * How much of each pixel is map, from 0 to 1: the shape's own pixels are 1 and the rest 0,
 * except right at its border where a pixel mixing the map's colour and the backdrop's (the
 * render's anti-aliasing) gets the share of map its colour shows. Smoothed a little, so its
 * half-way line runs between the pixels, straight where the render's edge is.
 */
function coverage(image: RawImage, shape: Uint8Array, params: Params) {
	const { width, height, channels, data } = image;
	const size = width * height;
	const backdrop = predictedBackdrop(
		image,
		nearDetail(image, params),
		shape,
		params,
	);

	// the map's colour near its border: the shape's pixels a little inside it, spread outwards
	const inner = morph(shape, width, height, 0, 2);
	const innerWeight = new Float32Array(size);
	const innerSums = [0, 1, 2].map(() => new Float32Array(size));
	for (let i = 0; i < size; i++) {
		if (!inner[i]) continue;
		innerWeight[i] = 1;
		for (let channel = 0; channel < 3; channel++) {
			innerSums[channel][i] = data[i * channels + channel];
		}
	}
	for (const values of [innerWeight, ...innerSums]) {
		for (let pass = 0; pass < 2; pass++) boxBlur(values, width, height, 2);
	}

	const grown = morph(shape, width, height, 1, 1);
	const shrunk = morph(shape, width, height, 0, 1);
	const field = Float32Array.from(shape);
	for (let i = 0; i < size; i++) {
		if (!grown[i] || shrunk[i]) continue;
		if (!backdrop.isKnown(i) || innerWeight[i] < 0.05) continue;

		let along = 0;
		let lengthSquared = 0;
		for (let channel = 0; channel < 3; channel++) {
			const back = backdrop.colour(i, channel);
			const towardsMap = innerSums[channel][i] / innerWeight[i] - back;
			along += (data[i * channels + channel] - back) * towardsMap;
			lengthSquared += towardsMap * towardsMap;
		}
		if (lengthSquared < params.mixMinContrast ** 2) continue;

		field[i] = Math.min(Math.max(along / lengthSquared, 0), 1);
	}

	const blurred = Float32Array.from(field);
	tentBlur(blurred, width, height);
	return blurred;
}

/** [1, 2, 1] / 4 blur in place, rows then columns. */
function tentBlur(values: Float32Array, width: number, height: number) {
	const line = new Float32Array(Math.max(width, height));
	const pass = (
		length: number,
		lines: number,
		stride: number,
		step: number,
	) => {
		for (let lineIndex = 0; lineIndex < lines; lineIndex++) {
			for (let along = 0; along < length; along++) {
				line[along] = values[lineIndex * stride + along * step];
			}
			for (let along = 0; along < length; along++) {
				const before = line[Math.max(along - 1, 0)];
				const after = line[Math.min(along + 1, length - 1)];
				values[lineIndex * stride + along * step] =
					(before + 2 * line[along] + after) / 4;
			}
		}
	};
	pass(width, height, width, 1);
	pass(height, width, 1, width);
}

/**
 * The closed lines where `field` crosses `level`, longest first, leaving out specks shorter than
 * {@link MIN_LOOP_POINTS} (marching squares between pixel centres,
 * outside the image counting as 0), with sub-pixel corners in render coordinates.
 */
export function isoContours(
	field: Float32Array,
	width: number,
	height: number,
	level: number,
): Point[][] {
	const valueAt = (x: number, y: number) =>
		x < 0 || y < 0 || x >= width || y >= height ? 0 : field[y * width + x];
	// grid edges between pixel centres: horizontal ones from (x, y) to (x + 1, y), vertical ones
	// from (x, y) to (x, y + 1), for x and y from -1 to the size, so the padding is included
	const columns = width + 2;
	const rows = height + 2;
	const horizontalId = (x: number, y: number) => (y + 1) * columns + (x + 1);
	const verticalId = (x: number, y: number) =>
		columns * rows + (y + 1) * columns + (x + 1);
	const crossing = new Map<number, Point>();
	const links = new Map<number, number[]>();
	const link = (a: number, b: number) => {
		for (const [from, to] of [
			[a, b],
			[b, a],
		]) {
			const list = links.get(from);
			if (list) list.push(to);
			else links.set(from, [to]);
		}
	};
	const pointOn = (
		id: number,
		[ax, ay]: Point,
		[bx, by]: Point,
		va: number,
		vb: number,
	) => {
		if (!crossing.has(id)) {
			const t = (level - va) / (vb - va);
			crossing.set(id, [ax + (bx - ax) * t + 0.5, ay + (by - ay) * t + 0.5]);
		}
		return id;
	};

	for (let y = -1; y < height; y++) {
		for (let x = -1; x < width; x++) {
			const topLeft = valueAt(x, y);
			const topRight = valueAt(x + 1, y);
			const bottomRight = valueAt(x + 1, y + 1);
			const bottomLeft = valueAt(x, y + 1);
			const index =
				(topLeft >= level ? 8 : 0) |
				(topRight >= level ? 4 : 0) |
				(bottomRight >= level ? 2 : 0) |
				(bottomLeft >= level ? 1 : 0);
			if (index === 0 || index === 15) continue;

			const top = () =>
				pointOn(horizontalId(x, y), [x, y], [x + 1, y], topLeft, topRight);
			const bottom = () =>
				pointOn(
					horizontalId(x, y + 1),
					[x, y + 1],
					[x + 1, y + 1],
					bottomLeft,
					bottomRight,
				);
			const left = () =>
				pointOn(verticalId(x, y), [x, y], [x, y + 1], topLeft, bottomLeft);
			const right = () =>
				pointOn(
					verticalId(x + 1, y),
					[x + 1, y],
					[x + 1, y + 1],
					topRight,
					bottomRight,
				);
			const centreIsInside =
				(topLeft + topRight + bottomRight + bottomLeft) / 4 >= level;

			switch (index) {
				case 1:
				case 14:
					link(left(), bottom());
					break;
				case 2:
				case 13:
					link(bottom(), right());
					break;
				case 3:
				case 12:
					link(left(), right());
					break;
				case 4:
				case 11:
					link(top(), right());
					break;
				case 6:
				case 9:
					link(top(), bottom());
					break;
				case 7:
				case 8:
					link(left(), top());
					break;
				case 5:
					if (centreIsInside) {
						link(left(), top());
						link(bottom(), right());
					} else {
						link(left(), bottom());
						link(top(), right());
					}
					break;
				case 10:
					if (centreIsInside) {
						link(left(), bottom());
						link(top(), right());
					} else {
						link(left(), top());
						link(bottom(), right());
					}
					break;
			}
		}
	}

	const visited = new Set<number>();
	const loops: Point[][] = [];
	for (const start of links.keys()) {
		if (visited.has(start)) continue;

		const loop: Point[] = [];
		let previous = -1;
		let current = start;
		while (!visited.has(current)) {
			visited.add(current);
			loop.push(crossing.get(current)!);
			const next = links.get(current)!.find((id) => id !== previous);
			if (next === undefined) break;
			previous = current;
			current = next;
		}
		if (loop.length >= MIN_LOOP_POINTS) loops.push(loop);
	}
	return loops.sort((a, b) => b.length - a.length);
}

/** The map's shape in one MINI render (1 for its pixels) and the colour models that settled its border. */
function detectShape(
	image: RawImage,
	params: Params,
	onStage: StageListener | undefined,
) {
	const { width, height } = image;
	const edges = edgeMask(image, params.edgeThreshold);
	let shape = largestPart(roughShape(image, edges, params), width, height);
	onStage?.("rough", shape);
	const detail = nearDetail(image, params);
	for (let round = 0; round < params.refineRounds; round++) {
		shape = largestPart(refined(image, detail, shape, params), width, height);
	}
	onStage?.("refined", shape);
	const { shape: cut, models } = cutBorder(image, shape, params);
	const result = largestPart(cut, width, height);
	onStage?.("cut", result);
	return { shape: result, models };
}

/** Edges closed into a solid shape, with grey pixels near an edge counting as map. */
function roughShape(image: RawImage, edges: Uint8Array, params: Params) {
	const { greyMaxSpread, greyNearEdge, closingRadius, openingRadius } = params;
	const { width, height } = image;
	const grownEdges = morph(edges, width, height, 1, closingRadius);
	const nearEdge = morph(edges, width, height, 1, greyNearEdge);
	const grey = greyMask(image, greyMaxSpread);
	const barrier = new Uint8Array(width * height);
	for (let i = 0; i < barrier.length; i++) {
		barrier[i] = grownEdges[i] || (grey[i] && nearEdge[i]) ? 1 : 0;
	}
	const closed = morph(
		fillEnclosed(barrier, image),
		width,
		height,
		0,
		closingRadius,
	);
	return morph(
		morph(closed, width, height, 0, openingRadius),
		width,
		height,
		1,
		openingRadius,
	);
}

/**
 * The shape with the pixels near its border classified again: backdrop when close to the
 * backdrop's colour predicted from the backdrop pixels around, otherwise map.
 */
function refined(
	image: RawImage,
	detail: Uint8Array,
	shape: Uint8Array,
	params: Params,
) {
	const { width, height, channels, data } = image;
	const backdrop = predictedBackdrop(image, detail, shape, params);
	const grown = morph(shape, width, height, 1, params.refineReach);
	const shrunk = morph(shape, width, height, 0, params.refineReach);
	const result = new Uint8Array(shape);
	for (let i = 0; i < result.length; i++) {
		if (!grown[i] || shrunk[i] || !backdrop.isKnown(i)) continue;

		result[i] =
			backdrop.distance(data, i * channels, i) > params.backdropDistance
				? 1
				: 0;
	}
	return result;
}

/**
 * The backdrop's colour around the shape, spread from the backdrop pixels a little away from it
 * (and from any `detail` of the render) over the shape's border.
 */
function predictedBackdrop(
	{ width, height, channels, data }: RawImage,
	detail: Uint8Array,
	shape: Uint8Array,
	params: Params,
) {
	const size = width * height;
	const nearShape = morph(shape, width, height, 1, params.backdropGap);
	const weight = new Float32Array(size);
	const sums = [0, 1, 2].map(() => new Float32Array(size));
	for (let i = 0; i < size; i++) {
		if (nearShape[i] || detail[i]) continue;
		weight[i] = 1;
		for (let channel = 0; channel < 3; channel++) {
			sums[channel][i] = data[i * channels + channel];
		}
	}
	for (const values of [weight, ...sums]) {
		for (let pass = 0; pass < 3; pass++) {
			boxBlur(values, width, height, params.backdropBlurRadius);
		}
	}

	return {
		/** The predicted backdrop colour's channel at pixel `i`. */
		colour: (i: number, channel: number) => sums[channel][i] / weight[i],
		/** Whether enough backdrop is near the pixel to predict its colour. */
		isKnown: (i: number) => weight[i] >= params.minBackdropWeight,
		/** RGB distance of the pixel at `offset` of `pixels` from the backdrop predicted at pixel `i`. */
		distance: (pixels: Uint8Array, offset: number, i: number) => {
			let squared = 0;
			for (let channel = 0; channel < 3; channel++) {
				const difference =
					pixels[offset + channel] - sums[channel][i] / weight[i];
				squared += difference * difference;
			}
			return Math.sqrt(squared);
		},
	};
}

/**
 * The shape with the pixels near its border split into map and backdrop at the cheapest closed
 * boundary. Each pixel of the uncertain band (within {@link DEFAULT_PARAMS.cutReach} of the
 * border) leans to the map or the backdrop by which colour model fits it better, both learned
 * only from pixels surely outside or inside the band (`colour-models.ts`), and away from the map
 * when no sharp edge is near: the render is crisp, so a smooth patch is blurred backdrop even in
 * the map's colours, e.g. a white bokeh ball against a white wall. Cutting between two
 * similar pixels costs a lot, across a crisp step of the render little, so zigzags and notches
 * cost boundary length and only what the image clearly shows stays.
 */
function cutBorder(image: RawImage, shape: Uint8Array, params: Params) {
	const { width, height, channels, data } = image;
	const reach = params.cutReach;
	const nearCrispDetail = morph(
		edgeMask(image, params.cutDetailThreshold),
		width,
		height,
		1,
		params.cutDetailReach,
	);
	const grown = morph(shape, width, height, 1, reach);
	const shrunk = morph(shape, width, height, 0, reach);
	const deep = morph(shape, width, height, 0, reach * PALETTE_DEPTH);
	const nearBorder = shape.map((value, i) => value & (1 - deep[i]));
	// the backdrop is blurred: a pixel a little outside the shape with no detail around is surely
	// backdrop, while a wall the shape left out has its rivets and edges
	const outside = morph(shape, width, height, 1, params.sureBackdropGap);
	const nearSharp = nearDetail(image, params);
	const sureBackdrop = outside.map(
		(value, i) => (1 - value) & (1 - nearSharp[i]),
	);
	const models = ColourModels.learn({
		image,
		sureBackdrop,
		sureMap: shrunk,
		nearBorder,
	});

	const nodeOf = new Int32Array(width * height).fill(-1);
	const pixels: number[] = [];
	for (let i = 0; i < nodeOf.length; i++) {
		if (grown[i] && !shrunk[i]) {
			nodeOf[i] = pixels.length;
			pixels.push(i);
		}
	}

	const graph = new FlowGraph(pixels.length);
	const linkWeight = (a: number, b: number) => {
		let step = 0;
		for (let channel = 0; channel < 3; channel++) {
			step = Math.max(
				step,
				Math.abs(data[a * channels + channel] - data[b * channels + channel]),
			);
		}
		return (
			params.cutSmoothness *
				Math.exp(-(step * step) / (2 * params.cutStepScale ** 2)) +
			params.cutLength
		);
	};
	const fitCost = (distance: number) =>
		(params.cutRegion * Math.min(distance, params.cutMaxDistance) ** 2) /
		(2 * params.cutColourNoise ** 2);

	for (const [node, i] of pixels.entries()) {
		const backdropDistance = models.backdropDistance(i);
		// being map costs how badly the map's palette fits, being backdrop how badly the backdrop does
		let sourceCapacity = fitCost(backdropDistance ?? params.cutMaxDistance);
		let sinkCapacity =
			fitCost(models.mapDistance(i)) +
			(nearCrispDetail[i] ? 0 : fitCost(params.cutBlurredMisfit));

		for (const neighbour of neighboursOf(i, width, height)) {
			const weight = linkWeight(i, neighbour);
			const other = nodeOf[neighbour];
			if (other >= 0) {
				// right and down only, so every pair is linked once
				if (neighbour > i) graph.addEdge(node, other, weight, weight);
			} else if (shrunk[neighbour]) {
				sourceCapacity += weight;
			} else {
				sinkCapacity += weight;
			}
		}
		graph.addTerminals(node, sourceCapacity, sinkCapacity);
	}

	const side = graph.minCut();
	const result = new Uint8Array(shape);
	for (const [node, i] of pixels.entries()) result[i] = side[node];

	return { shape: result, models };
}

/**
 * Pixels with any detail of the render near, even faint (a wall's rivets): never surely backdrop,
 * which is blurred, so the backdrop's colour isn't learned from them.
 */
function nearDetail(image: RawImage, params: Params) {
	return morph(
		edgeMask(image, params.sureBackdropEdgeThreshold),
		image.width,
		image.height,
		1,
		params.sureBackdropGap,
	);
}

/**
 * The shape with holes where the backdrop shows through a gap in the map, one at each of
 * `seeds` (a gap may also open to the outside, a notch the shape took in): the opening around the
 * seed within the shape, as far as its colour flows on smoothly and no edge of the
 * render is met (the backdrop being blurred smooth, the map's walls sharp). Which gaps are holes
 * is told, not guessed: a smooth uniform part of the map (a floor, a pool, a spawn pad) looks just
 * like a gap, while the opening's exact shape is the image's. An opening spreading far is a
 * misplaced seed leaking into the map, which an error says.
 */
function withoutHoles(
	image: RawImage,
	shape: Uint8Array,
	seeds: Point[],
	params: Params,
) {
	const { width, height, channels, data } = image;
	const edges = edgeMask(image, params.edgeThreshold);
	const colourStep = (a: number, b: number) => {
		let step = 0;
		for (let channel = 0; channel < 3; channel++) {
			step = Math.max(
				step,
				Math.abs(data[a * channels + channel] - data[b * channels + channel]),
			);
		}
		return step;
	};

	const result = new Uint8Array(shape);
	for (const [seedX, seedY] of seeds) {
		const start = Math.round(seedY) * width + Math.round(seedX);
		const opening = [start];
		const inOpening = new Set(opening);
		// the loop also visits the pixels pushed while it runs
		for (const i of opening) {
			if (opening.length > params.holeMaxArea) {
				throw new Error(
					`The hole at ${seedX},${seedY} spreads over ${params.holeMaxArea} pixels, is it on the map?`,
				);
			}
			for (const neighbour of neighboursOf(i, width, height)) {
				if (
					inOpening.has(neighbour) ||
					!shape[neighbour] ||
					edges[neighbour] ||
					colourStep(i, neighbour) > HOLE_MAX_COLOUR_STEP
				) {
					continue;
				}
				inOpening.add(neighbour);
				opening.push(neighbour);
			}
		}
		for (const i of opening) result[i] = 0;
		growOverRim(image, result, inOpening, opening);
	}
	return result;
}

/**
 * Grows a hole over its blurred rim: a pixel next to it goes with the hole while its colour is
 * more the opening's than the map's around it (the colour a little further out), i.e. it is
 * mostly backdrop.
 */
function growOverRim(
	{ width, height, channels, data }: RawImage,
	shape: Uint8Array,
	inHole: Set<number>,
	opening: number[],
) {
	const mean = (pixels: Iterable<number>) => {
		const sum = [0, 0, 0];
		let count = 0;
		for (const i of pixels) {
			for (let channel = 0; channel < 3; channel++) {
				sum[channel] += data[i * channels + channel];
			}
			count++;
		}
		return sum.map((value) => value / Math.max(count, 1));
	};
	const holeMask = Uint8Array.from({ length: width * height }, (_, i) =>
		inHole.has(i) ? 1 : 0,
	);
	const near = morph(holeMask, width, height, 1, HOLE_RIM_GROWTH);
	const far = morph(holeMask, width, height, 1, HOLE_RIM_GROWTH + 3);
	const ring: number[] = [];
	for (let i = 0; i < far.length; i++) {
		if (far[i] && !near[i] && shape[i]) ring.push(i);
	}
	const backdrop = mean(opening);
	const map = mean(ring);
	const towardsBackdrop = backdrop.map(
		(value, channel) => value - map[channel],
	);
	const lengthSquared = towardsBackdrop.reduce(
		(sum, value) => sum + value ** 2,
		0,
	);
	if (lengthSquared < 1) return;

	let front = opening;
	for (let step = 0; step < HOLE_RIM_GROWTH && front.length > 0; step++) {
		const next: number[] = [];
		for (const i of front) {
			for (const neighbour of neighboursOf(i, width, height)) {
				if (!shape[neighbour]) continue;
				let along = 0;
				for (let channel = 0; channel < 3; channel++) {
					along +=
						(data[neighbour * channels + channel] - map[channel]) *
						towardsBackdrop[channel];
				}
				if (along / lengthSquared < 0.5) continue;
				shape[neighbour] = 0;
				next.push(neighbour);
			}
		}
		front = next;
	}
}

/**
 * The shape without colourful patches free of sharp edges at or just inside its border, i.e.
 * backdrop enclosed by a faint line of the render.
 */
function withoutColourfulBorder(
	shape: Uint8Array,
	image: RawImage,
	params: Params,
) {
	const { width, height, channels, data } = image;
	const nearEdge = morph(
		edgeMask(image, params.edgeThreshold),
		width,
		height,
		1,
		2,
	);
	const nearOutside = morph(
		shape.map((value) => 1 - value),
		width,
		height,
		1,
		params.colourfulBorderReach,
	);
	const colourful = new Uint8Array(shape.length);
	for (let i = 0; i < colourful.length; i++) {
		if (!shape[i] || nearEdge[i]) continue;
		const o = i * channels;
		const spread =
			Math.max(data[o], data[o + 1], data[o + 2]) -
			Math.min(data[o], data[o + 1], data[o + 2]);
		if (spread > params.colourfulMinSpread) colourful[i] = 1;
	}

	const result = new Uint8Array(shape);
	for (const patch of patches(colourful, width, height)) {
		if (
			patch.length >= params.colourfulMinArea &&
			patch.some((i) => nearOutside[i])
		) {
			for (const i of patch) result[i] = 0;
		}
	}
	return result;
}

/** The pixels of every 4-connected part of the mask. */
export function patches(mask: Uint8Array, width: number, height: number) {
	const seen = new Uint8Array(mask.length);
	const result: number[][] = [];
	for (let first = 0; first < mask.length; first++) {
		if (!mask[first] || seen[first]) continue;

		const patch: number[] = [];
		const stack = [first];
		seen[first] = 1;
		while (stack.length > 0) {
			const i = stack.pop()!;
			patch.push(i);
			for (const next of neighboursOf(i, width, height)) {
				if (mask[next] && !seen[next]) {
					seen[next] = 1;
					stack.push(next);
				}
			}
		}
		result.push(patch);
	}
	return result;
}

/** The shape without strips narrower than twice `radius`. */
function opened(
	shape: Uint8Array,
	width: number,
	height: number,
	radius: number,
) {
	return morph(
		morph(shape, width, height, 0, radius),
		width,
		height,
		1,
		radius,
	);
}

/** The shape with single pixel bumps and dents evened out, so the traced border is calm. */
function smoothed(shape: Uint8Array, width: number, height: number) {
	const values = Float32Array.from(shape);
	boxBlur(values, width, height, 1);
	boxBlur(values, width, height, 1);
	const result = new Uint8Array(shape.length);
	for (let i = 0; i < result.length; i++) result[i] = values[i] >= 0.5 ? 1 : 0;
	return result;
}

/** Only the biggest 4-connected part of the mask. */
function largestPart(mask: Uint8Array, width: number, height: number) {
	return biggestPart(mask, width, height)?.mask ?? mask;
}

function edgeMask(
	{ width, height, channels, data }: RawImage,
	threshold: number,
) {
	const edges = new Uint8Array(width * height);
	const rowStride = width * channels;
	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const o = (y * width + x) * channels;
			for (let channel = 0; channel < 3; channel++) {
				const c = o + channel;
				const laplacian =
					4 * data[c] -
					data[c - channels] -
					data[c + channels] -
					data[c - rowStride] -
					data[c + rowStride];
				if (Math.abs(laplacian) >= threshold) {
					edges[y * width + x] = 1;
					break;
				}
			}
		}
	}
	return edges;
}

function greyMask(
	{ width, height, channels, data }: RawImage,
	maxSpread: number,
) {
	const grey = new Uint8Array(width * height);
	for (let i = 0; i < grey.length; i++) {
		const o = i * channels;
		const spread =
			Math.max(data[o], data[o + 1], data[o + 2]) -
			Math.min(data[o], data[o + 1], data[o + 2]);
		if (spread <= maxSpread) grey[i] = 1;
	}
	return grey;
}

/** Square dilation (`value` 1) or erosion (`value` 0) by `radius`, rows then columns. */
export function morph(
	mask: Uint8Array,
	width: number,
	height: number,
	value: 0 | 1,
	radius: number,
) {
	/** Counts the pixels of `value` in a sliding window, outside the image counting as 0. */
	const pass = (
		source: Uint8Array,
		length: number,
		lines: number,
		lineStride: number,
		alongStride: number,
	) => {
		const result = new Uint8Array(source.length);
		const isValue = (line: number, along: number) =>
			along >= 0 &&
			along < length &&
			source[line * lineStride + along * alongStride] === value
				? 1
				: 0;
		for (let line = 0; line < lines; line++) {
			let count = 0;
			for (let along = -radius; along <= radius; along++) {
				count += isValue(line, along);
			}
			for (let along = 0; along < length; along++) {
				result[line * lineStride + along * alongStride] =
					count > 0 ? value : 1 - value;
				count +=
					isValue(line, along + radius + 1) - isValue(line, along - radius);
			}
		}
		return result;
	};

	const rows = pass(mask, width, height, width, 1);
	return pass(rows, height, width, 1, width);
}

/** Everything the backdrop around the image's border can't reach without crossing the barrier. */
export function fillEnclosed(
	barrier: Uint8Array,
	{ width, height }: Pick<RawImage, "width" | "height">,
) {
	const outside = new Uint8Array(width * height);
	const stack: number[] = [];
	const visit = (i: number) => {
		if (barrier[i] || outside[i]) return;
		outside[i] = 1;
		stack.push(i);
	};
	for (let x = 0; x < width; x++) {
		visit(x);
		visit((height - 1) * width + x);
	}
	for (let y = 0; y < height; y++) {
		visit(y * width);
		visit(y * width + width - 1);
	}
	while (stack.length > 0) {
		const i = stack.pop()!;
		const x = i % width;
		if (x > 0) visit(i - 1);
		if (x < width - 1) visit(i + 1);
		if (i >= width) visit(i - width);
		if (i < width * (height - 1)) visit(i + width);
	}

	const shape = new Uint8Array(width * height);
	for (let i = 0; i < shape.length; i++) shape[i] = outside[i] ? 0 : 1;
	return shape;
}

/** The biggest 4-connected part of the mask, with its topmost, leftmost pixel. `null` for an empty mask. */
function biggestPart(mask: Uint8Array, width: number, height: number) {
	const labels = new Int32Array(width * height);
	let best: { label: number; area: number; start: number } | null = null;
	let label = 0;

	for (let first = 0; first < mask.length; first++) {
		if (!mask[first] || labels[first]) continue;

		label++;
		const stack = [first];
		labels[first] = label;
		let area = 0;
		while (stack.length > 0) {
			const i = stack.pop()!;
			area++;
			for (const next of neighboursOf(i, width, height)) {
				if (mask[next] && !labels[next]) {
					labels[next] = label;
					stack.push(next);
				}
			}
		}
		if (!best || area > best.area) best = { label, area, start: first };
	}
	if (!best) return null;

	const partMask = new Uint8Array(width * height);
	for (let i = 0; i < partMask.length; i++) {
		if (labels[i] === best.label) partMask[i] = 1;
	}
	return { mask: partMask, start: best.start };
}

/** Ramer–Douglas–Peucker on a closed polygon, split at its two farthest apart points. */
export function simplifyClosed(points: Point[], tolerance: number): Point[] {
	if (points.length <= 4) return points;

	const first = 0;
	let farthest = 0;
	let farthestDistance = -1;
	for (let i = 1; i < points.length; i++) {
		const distance = Math.hypot(
			points[i][0] - points[first][0],
			points[i][1] - points[first][1],
		);
		if (distance > farthestDistance) {
			farthestDistance = distance;
			farthest = i;
		}
	}

	const there = simplifyOpen(points.slice(first, farthest + 1), tolerance);
	const back = simplifyOpen(
		[...points.slice(farthest), points[first]],
		tolerance,
	);
	return [...there.slice(0, -1), ...back.slice(0, -1)];
}

function simplifyOpen(points: Point[], tolerance: number): Point[] {
	if (points.length <= 2) return points;

	const [ax, ay] = points[0];
	const [bx, by] = points[points.length - 1];
	const length = Math.hypot(bx - ax, by - ay);
	let farthest = 0;
	let farthestDistance = 0;
	for (let i = 1; i < points.length - 1; i++) {
		const [px, py] = points[i];
		const distance =
			length === 0
				? Math.hypot(px - ax, py - ay)
				: Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length;
		if (distance > farthestDistance) {
			farthestDistance = distance;
			farthest = i;
		}
	}

	if (farthestDistance <= tolerance)
		return [points[0], points[points.length - 1]];

	const left = simplifyOpen(points.slice(0, farthest + 1), tolerance);
	const right = simplifyOpen(points.slice(farthest), tolerance);
	return [...left.slice(0, -1), ...right];
}
