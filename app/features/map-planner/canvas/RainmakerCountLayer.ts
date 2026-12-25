/**
 * The Rainmaker count all over the map, shown on demand for one team: what
 * the game would show with that team's carrier standing on each piece of
 * floor, as colours from just under the full count (cold) down to 1 at the
 * goal (hot) with the number written here and there, not under the map's
 * marks, and not on floor ink doesn't stick to. Follows the plan's cleared
 * checkpoints, the count being another before a team has broken one. The
 * counts are read out of the map's count image (see `MapRainmaker`), loaded
 * when a count is first needed. It also tells the count at a single spot, for
 * a Rainmaker dropped on the map. Plain Konva and DOM, no Solid.
 */

import * as MapMarks from "../core/MapMarks";
import type * as MapProjection from "../core/MapProjection";
import * as MapRainmaker from "../core/MapRainmaker";
import type { PlanDocument, Point, TeamIndex } from "../core/PlanDocument";
import type { Box } from "../core/PlanGeometry";
import * as PlanMap from "../core/PlanMap";
import { plannerRainmakerCountsUrl } from "../plans-urls";
import type { BoardView } from "./BoardView";
import { TEXT_FONT_FAMILY, TEXT_FONT_WEIGHT } from "./DrawingLook";
import * as Konva from "./Konva";

/** The number is written on every pixel this many apart, in map pixels. */
const LABEL_STEP = 48;
const LABEL_FONT_SIZE = 11;
/** A number this near what a mark covers, in map pixels, is left out: about half its own width. */
const LABEL_CLEARANCE = 9;
/** The outline's width as a share of the font size. */
const LABEL_OUTLINE_WIDTH = 0.28;
/** A pixel at least this much floor has a count to tell. */
const FLOOR_SHARE = 0.5;
const FILL_ALPHA = 0.62;
const FULL_COUNT = 100;
/** The colours of counts from 100 down to 1, evenly apart. */
const COLOURS = [
	[52, 28, 110],
	[48, 96, 214],
	[32, 178, 160],
	[236, 200, 52],
	[240, 84, 36],
] as const;

/** See {@link create}. */
export interface RainmakerCountLayer {
	/** The map shown: its marks and its projection when it is a Rainmaker map, `null` for any other. */
	setMap: (
		key: PlanMap.MapKey,
		counted: {
			marks: PlanMap.MapMark[];
			projection: MapProjection.Projection;
		} | null,
	) => void;
	/** Shows the count of the team's carrier, `null` hiding it. */
	setTeam: (team: TeamIndex | null) => void;
	/** Hides the count with the map, e.g. until the user picked one. */
	setShown: (shown: boolean) => void;
	/** Each team's count with its carrier on the floor shown at a map point, `null` off the floor or before the counts have loaded. */
	countsAt: (point: Point) => [number, number] | null;
	/** Settles once the counts have loaded, or failed to. */
	ready: () => Promise<void>;
	destroy: () => void;
}

/** A Rainmaker map as the layer needs it. */
interface CountedMap {
	key: PlanMap.MapKey;
	/** Where the count image goes on the map. */
	box: Box;
	/** What the map's marks cover, where no number is written. */
	covered: Array<{ centre: Point; radius: number }>;
}

/** A count image's pixels: both teams' halves side by side, each `width` wide. */
interface CountImage {
	width: number;
	height: number;
	data: Uint8ClampedArray;
}

/** Adds the count to `parent`, a layer over the ink. */
export function create({
	parent,
	view,
	onCountsLoaded,
}: {
	parent: Konva.Layer;
	view: BoardView;
	/** The counts have loaded: {@link RainmakerCountLayer.countsAt} has answers now. */
	onCountsLoaded: () => void;
}): RainmakerCountLayer {
	let map: CountedMap | null = null;
	/** The counts on the board. After a skip to another phase of the stage the ones before stay until the new ones have loaded. */
	let loaded: { map: CountedMap; image: CountImage } | null = null;
	let countsLoaded = Promise.resolve();
	let loadingKey: PlanMap.MapKey | null = null;
	let team: TeamIndex | null = null;
	let isShown = true;
	/** The count drawn, kept until the team, its checkpoints or the map change. */
	let drawn: {
		team: TeamIndex;
		isCheckpointBroken: boolean;
		canvas: HTMLCanvasElement;
		labels: Array<{ count: number; at: Point }>;
	} | null = null;

	const shownTeam = () =>
		isShown && view.getDocument().objective.mode === "RM" ? team : null;

	/** The image is only loaded once something needs a count: the count shown all over, or a Rainmaker off its pedestal. */
	const loadCounts = () => {
		const { objective } = view.getDocument();
		const isNeeded =
			team !== null ||
			(objective.mode === "RM" && objective.rainmaker !== null);
		if (
			!map ||
			!isNeeded ||
			loaded?.map.key === map.key ||
			loadingKey === map.key
		) {
			return;
		}

		const wanted = map;
		const { key } = wanted;
		loadingKey = key;
		countsLoaded = loadCountImage(plannerRainmakerCountsUrl(key))
			.then((image) => {
				if (map !== wanted) return;

				loaded = { map: wanted, image };
				drawn = null;
				parent.batchDraw();
				onCountsLoaded();
			})
			.catch(() => {});
	};

	const shape = new Konva.Shape({
		listening: false,
		sceneFunc: (context) => {
			const countedTeam = shownTeam();
			if (countedTeam === null || !map || !loaded) return;

			const isCheckpointBroken = hasBrokenCheckpoint(
				view.getDocument(),
				countedTeam,
			);
			if (
				drawn?.team !== countedTeam ||
				drawn.isCheckpointBroken !== isCheckpointBroken
			) {
				drawn = {
					team: countedTeam,
					isCheckpointBroken,
					...drawCounts(
						loaded.image,
						loaded.map,
						countedTeam,
						isCheckpointBroken,
					),
				};
			}
			const { box } = loaded.map;
			context.save();
			context.globalAlpha = FILL_ALPHA;
			context.drawImage(drawn.canvas, box.x, box.y, box.width, box.height);
			context.globalAlpha = 1;

			context.font = `${TEXT_FONT_WEIGHT} ${LABEL_FONT_SIZE}px ${TEXT_FONT_FAMILY}`;
			context.textAlign = "center";
			context.textBaseline = "middle";
			context.lineJoin = "round";
			context.lineWidth = LABEL_FONT_SIZE * LABEL_OUTLINE_WIDTH;
			context.strokeStyle = "#000000";
			context.fillStyle = "#ffffff";
			for (const { count, at } of drawn.labels) {
				context.strokeText(String(count), at[0], at[1]);
				context.fillText(String(count), at[0], at[1]);
			}
			context.restore();
		},
	});
	parent.add(shape);

	const unsubscribe = view.subscribe(
		({ document, previous, isTabSwitchFrame }) => {
			if (isTabSwitchFrame || document.objective !== previous.objective) {
				loadCounts();
				parent.batchDraw();
			}
		},
	);

	return {
		setMap: (key, counted) => {
			const box = PlanMap.cutoutOf(key);
			map =
				counted && box
					? {
							key,
							box,
							// a rail is a thin line over a long way, what is written under it can be read
							covered: counted.marks
								.filter((mark) => mark.kind !== "rail")
								.map((mark) => MapMarks.coverOf(mark, counted.projection)),
						}
					: null;
			const isSameStage =
				loaded !== null &&
				PlanMap.parseKey(loaded.map.key)?.stageId ===
					PlanMap.parseKey(key)?.stageId;
			if (!map || !isSameStage) {
				loaded = null;
				drawn = null;
			}
			loadingKey = null;
			loadCounts();
			parent.batchDraw();
		},
		setTeam: (next) => {
			team = next;
			loadCounts();
			parent.batchDraw();
		},
		setShown: (shown) => {
			isShown = shown;
			parent.batchDraw();
		},
		countsAt: (point) => {
			if (!map || loaded?.map !== map) return null;

			const { image } = loaded;
			const { box } = map;
			const x = Math.floor(((point[0] - box.x) / box.width) * image.width);
			const y = Math.floor(((point[1] - box.y) / box.height) * image.height);
			const document = view.getDocument();
			const counts = ([0, 1] as const).map((countedTeam) => {
				const pixel = pixelAt(image, countedTeam, x, y);

				return pixel && pixel.share >= FLOOR_SHARE
					? pixel.counts[hasBrokenCheckpoint(document, countedTeam) ? 1 : 0]
					: null;
			});
			return counts[0] === null || counts[1] === null
				? null
				: [counts[0], counts[1]];
		},
		ready: () => countsLoaded,
		destroy: () => {
			unsubscribe();
			shape.destroy();
		},
	};
}

/** Whether the team has broken a checkpoint, which are the other team's, see `MapMarks.checkpointIds`. */
function hasBrokenCheckpoint(document: PlanDocument, team: TeamIndex) {
	return (
		document.objective.mode === "RM" &&
		MapMarks.hasClearedCheckpoint(
			document.objective.clearedCheckpoints,
			team === 0 ? 1 : 0,
		)
	);
}

/** The pixels of the count image at the url, read off a canvas. */
async function loadCountImage(url: string): Promise<CountImage> {
	const image = new window.Image();
	image.crossOrigin = "anonymous";
	image.src = url;
	await image.decode();

	const canvas = window.document.createElement("canvas");
	canvas.width = image.naturalWidth;
	canvas.height = image.naturalHeight;
	const context = canvas.getContext("2d", { willReadFrequently: true })!;
	context.drawImage(image, 0, 0);

	return {
		width: canvas.width / 2,
		height: canvas.height,
		data: context.getImageData(0, 0, canvas.width, canvas.height).data,
	};
}

/** What the image tells of a team at a pixel of its half, `null` outside it. */
function pixelAt(image: CountImage, team: TeamIndex, x: number, y: number) {
	if (x < 0 || y < 0 || x >= image.width || y >= image.height) return null;

	const index = (y * image.width * 2 + team * image.width + x) * 4;
	return MapRainmaker.fromImagePixel(
		image.data[index],
		image.data[index + 1],
		image.data[index + 2],
	);
}

/**
 * The team's counts in their colours on a canvas of its own, a pixel as opaque as it is floor, and
 * the counts to write over it in map points, none where one of the map's marks is.
 */
function drawCounts(
	image: CountImage,
	{
		box,
		covered,
	}: { box: Box; covered: Array<{ centre: Point; radius: number }> },
	team: TeamIndex,
	isCheckpointBroken: boolean,
) {
	const canvas = window.document.createElement("canvas");
	canvas.width = image.width;
	canvas.height = image.height;
	const context = canvas.getContext("2d")!;
	const colours = context.createImageData(image.width, image.height);
	const labels: Array<{ count: number; at: Point }> = [];

	for (let y = 0; y < image.height; y++) {
		for (let x = 0; x < image.width; x++) {
			const { counts, share } = pixelAt(image, team, x, y)!;
			const count = counts[isCheckpointBroken ? 1 : 0];
			// where the count is still full there is nothing to tell
			if (share === 0 || count >= FULL_COUNT) continue;

			colours.data.set(
				[...colourOf(count), Math.round(share * 255)],
				(y * image.width + x) * 4,
			);

			const isLabelled =
				x % LABEL_STEP === LABEL_STEP / 2 &&
				y % LABEL_STEP === LABEL_STEP / 2 &&
				share >= FLOOR_SHARE;
			if (!isLabelled) continue;

			const at: Point = [
				box.x + ((x + 0.5) / image.width) * box.width,
				box.y + ((y + 0.5) / image.height) * box.height,
			];
			const isCovered = covered.some(
				({ centre, radius }) =>
					Math.hypot(at[0] - centre[0], at[1] - centre[1]) <
					radius + LABEL_CLEARANCE,
			);
			if (!isCovered) labels.push({ count, at });
		}
	}
	context.putImageData(colours, 0, 0);

	return { canvas, labels };
}

/** The red, green and blue of a count, see {@link COLOURS}. */
function colourOf(count: number) {
	const along =
		((FULL_COUNT - count) / (FULL_COUNT - 1)) * (COLOURS.length - 1);
	const first = Math.min(Math.floor(along), COLOURS.length - 2);
	const share = along - first;

	return COLOURS[first].map((channel, index) =>
		Math.round(channel + (COLOURS[first + 1][index] - channel) * share),
	);
}
