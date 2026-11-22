/** biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Sheets for checking the cutouts by eye, written to scripts/output/planner-review/:
 *
 * - `spots.png` (notes in `spots.txt`): every spot of review-spots.json (known trouble spots, each
 *   with what is right there), zoomed: the render with the outline, the cutout as last reviewed,
 *   the cutout now. A fix that breaks an earlier one shows up here. Add a spot for every misread.
 * - `audit.png`, `audit.txt`: opaque, colourful pixels of the cutouts near their edge, in
 *   clusters, biggest first: backdrop left in, or a decal of the map (spawn rings) at its edge.
 *   The cluster count and pixels are printed, to compare runs.
 * - `overview-N.png`: every cutout whole, for anything gross.
 * - `trace.png` with --trace: the map's shape after each stage of the detection around a point,
 *   for finding the stage that goes wrong.
 *
 * The reviewed cutouts are kept in `last/` as the next run's "last reviewed" column.
 *
 *   pnpm planner:review-cutouts <assets repo>/assets/planner-maps [--keys=0-SZ,7-TC] [--trace=19-SZ:1068,765]
 */
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import sharp, { type OverlayOptions, type Region } from "sharp";
import * as v from "valibot";
import type { Point } from "../../app/features/map-planner/core/PlanDocument";
import { MAP_SIZE } from "../../app/features/map-planner/core/PlanDocument";
import * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import { neighboursOf } from "./image-ops";
import {
	CUTOUTS_OUTPUT_DIR,
	readCutout,
	readMapData,
	renderFileName,
} from "./map-files";
import { outlineOf } from "./map-outlines";
import { DETECTION_STAGES } from "./outline-detection";

const OUTPUT_DIR = resolve("scripts/output/planner-review");
const LAST_DIR = join(OUTPUT_DIR, "last");
const SPOTS_PATH = resolve("scripts/map-planner/review-spots.json");
/** Side of a zoomed spot in render pixels, and its zoom. */
const SPOT_SIZE = 64;
const SPOT_ZOOM = 3;
const SPOT_COLUMNS = 2;
/** Background the cutouts are shown on, far from every map's and backdrop's colours. */
const BACKGROUND = "#0b0f1f";
/** Opaque pixels this close to the cutout's edge, with a larger RGB spread, are audited. */
const AUDIT_EDGE_DISTANCE = 5;
const AUDIT_MIN_SPREAD = 45;
const AUDIT_MIN_CLUSTER = 12;
const AUDIT_SHEET_SPOTS = 40;
const OVERVIEW_TILE = { width: 480, height: 270 };
const OVERVIEW_COLUMNS = 5;
const OVERVIEW_PER_SHEET = 35;

const SPOTS_SCHEMA = v.array(
	v.strictObject({
		key: v.string(),
		at: v.tuple([v.number(), v.number()]),
		/** What is right at the spot: kept as map, cut as backdrop, or not decided yet. */
		expect: v.picklist(["map", "backdrop", "open"]),
		note: v.string(),
	}),
);

type Spot = v.InferOutput<typeof SPOTS_SCHEMA>[number];

const args = process.argv.slice(2);
const rendersDir = args.find((arg) => !arg.startsWith("--"));
const onlyKeys = optionOf("keys")?.split(",") ?? [];
const trace = optionOf("trace");

if (!rendersDir || !existsSync(rendersDir)) {
	console.error(
		"Usage: pnpm planner:review-cutouts <assets repo>/assets/planner-maps [--keys=0-SZ,7-TC] [--trace=19-SZ:1068,765]",
	);
	process.exit(1);
}

const keys = PlanMap.allKeys().filter(
	(key) => (onlyKeys.length === 0 || onlyKeys.includes(key)) && readCutout(key),
);
mkdirSync(OUTPUT_DIR, { recursive: true });

const spots = v
	.parse(SPOTS_SCHEMA, JSON.parse(readFileSync(SPOTS_PATH, "utf8")))
	.filter((spot) => keys.includes(spot.key as PlanMap.MapKey));
await writeSpotSheet(spots, join(OUTPUT_DIR, "spots.png"));
console.info(`spots.png: ${spots.length} spots`);

const clusters = (await Promise.all(keys.map(auditClusters))).flat();
clusters.sort((a, b) => b.size - a.size);
writeFileSync(
	join(OUTPUT_DIR, "audit.txt"),
	`${clusters.map((cluster) => `${cluster.key} ${cluster.at.join(",")} ${cluster.size}`).join("\n")}\n`,
);
await writeSpotSheet(
	clusters.slice(0, AUDIT_SHEET_SPOTS).map((cluster) => ({
		key: cluster.key,
		at: cluster.at,
		expect: "open" as const,
		note: `${cluster.size} px`,
	})),
	join(OUTPUT_DIR, "audit.png"),
);
console.info(
	`audit.png: ${clusters.length} clusters, ${clusters.reduce((sum, cluster) => sum + cluster.size, 0)} px`,
);

const overviews = await writeOverviews(keys);
console.info(`overview-1..${overviews}.png: ${keys.length} cutouts`);

if (trace) {
	await writeTrace(trace, join(OUTPUT_DIR, "trace.png"));
	console.info("trace.png");
}

mkdirSync(LAST_DIR, { recursive: true });
for (const key of keys) {
	copyFileSync(
		join(CUTOUTS_OUTPUT_DIR, `${key}.avif`),
		join(LAST_DIR, `${key}.avif`),
	);
	writeFileSync(join(LAST_DIR, `${key}.json`), JSON.stringify(readCutout(key)));
}
console.info(`Sheets in ${OUTPUT_DIR}`);

/** One row per spot: render with the outline, cutout as last reviewed, cutout now. */
async function writeSpotSheet(sheetSpots: Spot[], path: string) {
	if (sheetSpots.length === 0) {
		rmSync(path, { force: true });
		return;
	}

	const tile = SPOT_SIZE * SPOT_ZOOM;
	const rowWidth = tile * 3 + 12;
	const tiles: OverlayOptions[] = [];
	for (const [index, spot] of sheetSpots.entries()) {
		const key = spot.key as PlanMap.MapKey;
		const left = Math.round(
			Math.min(
				Math.max(spot.at[0] - SPOT_SIZE / 2, 0),
				MAP_SIZE.width - SPOT_SIZE,
			),
		);
		const top = Math.round(
			Math.min(
				Math.max(spot.at[1] - SPOT_SIZE / 2, 0),
				MAP_SIZE.height - SPOT_SIZE,
			),
		);
		const box = { left, top, width: SPOT_SIZE, height: SPOT_SIZE };
		const x = (index % SPOT_COLUMNS) * (rowWidth + 16);
		const y = Math.floor(index / SPOT_COLUMNS) * (tile + 4);

		const label = `${index + 1} ${key} · ${spot.expect}`;
		tiles.push(
			{ input: await renderWithOutline(key, box, label), left: x, top: y },
			{
				input: await zoomed(await lastCutoutOnBackground(key), box),
				left: x + tile + 4,
				top: y,
			},
			{
				input: await zoomed(await cutoutOnBackground(key), box),
				left: x + 2 * (tile + 4),
				top: y,
			},
		);
	}

	const rows = Math.ceil(sheetSpots.length / SPOT_COLUMNS);
	writeFileSync(
		path.replace(/\.png$/, ".txt"),
		`${sheetSpots.map((spot, index) => `${index + 1} ${spot.key} ${spot.at.join(",")} ${spot.expect}: ${spot.note}`).join("\n")}\n`,
	);
	await sharp({
		create: {
			width: SPOT_COLUMNS * (rowWidth + 16),
			height: rows * (tile + 4),
			channels: 3,
			background: "#000",
		},
	})
		.composite(tiles)
		.png()
		.toFile(path);
}

async function renderWithOutline(
	key: PlanMap.MapKey,
	box: Region,
	label: string,
) {
	const tile = SPOT_SIZE * SPOT_ZOOM;
	const outline = readMapData(key)?.outline ?? [];
	const path = outline
		.map((polygon) => `M${polygon.map(([x, y]) => `${x} ${y}`).join(" L")} Z`)
		.join(" ");
	const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${tile}"><path transform="scale(${SPOT_ZOOM}) translate(${-box.left} ${-box.top})" d="${path}" fill="none" stroke="red" stroke-width="${0.8 / SPOT_ZOOM}"/><text x="3" y="12" font-size="11" font-family="sans-serif" fill="yellow" stroke="black" stroke-width="0.4">${escapeXml(label)}</text></svg>`;

	return sharp(await zoomed(join(rendersDir!, renderFileName(key)), box))
		.composite([{ input: Buffer.from(overlay) }])
		.png()
		.toBuffer();
}

/** The cutout drawn at its place on a render-sized background. */
async function cutoutOnBackground(key: PlanMap.MapKey) {
	const cutout = readCutout(key)!;
	return onBackground(
		join(CUTOUTS_OUTPUT_DIR, `${key}.avif`),
		cutout.x,
		cutout.y,
	);
}

/** {@link cutoutOnBackground} of the last review, plain background before the first one. */
async function lastCutoutOnBackground(key: PlanMap.MapKey) {
	const image = join(LAST_DIR, `${key}.avif`);
	const crop = join(LAST_DIR, `${key}.json`);
	if (!existsSync(image) || !existsSync(crop)) return onBackground(null, 0, 0);

	const { x, y } = JSON.parse(readFileSync(crop, "utf8"));
	return onBackground(image, x, y);
}

async function onBackground(image: string | null, x: number, y: number) {
	return sharp({
		create: {
			width: MAP_SIZE.width,
			height: MAP_SIZE.height,
			channels: 4,
			background: BACKGROUND,
		},
	})
		.composite(image ? [{ input: image, left: x, top: y }] : [])
		.png()
		.toBuffer();
}

async function zoomed(image: string | Buffer, box: Region) {
	return sharp(image)
		.extract(box)
		.resize(SPOT_SIZE * SPOT_ZOOM, SPOT_SIZE * SPOT_ZOOM, { kernel: "nearest" })
		.png()
		.toBuffer();
}

/** Clusters of opaque, colourful pixels near the cutout's edge, with their centre in the render. */
async function auditClusters(key: PlanMap.MapKey) {
	const cutout = readCutout(key)!;
	const { data, info } = await sharp(join(CUTOUTS_OUTPUT_DIR, `${key}.avif`))
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { width, height } = info;
	const size = width * height;

	// distance to the nearest transparent pixel, up to the audited one
	const distance = new Uint8Array(size).fill(255);
	let front: number[] = [];
	for (let i = 0; i < size; i++) {
		if (data[i * 4 + 3] < 128) {
			distance[i] = 0;
			front.push(i);
		}
	}
	for (let step = 1; step <= AUDIT_EDGE_DISTANCE; step++) {
		const next: number[] = [];
		for (const i of front) {
			for (const neighbour of neighboursOf(i, width, height)) {
				if (distance[neighbour] === 255) {
					distance[neighbour] = step;
					next.push(neighbour);
				}
			}
		}
		front = next;
	}

	const flagged = new Uint8Array(size);
	for (let i = 0; i < size; i++) {
		if (distance[i] === 0 || distance[i] === 255 || data[i * 4 + 3] < 200) {
			continue;
		}
		const spread =
			Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) -
			Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
		if (spread > AUDIT_MIN_SPREAD) flagged[i] = 1;
	}

	const found: Array<{ key: PlanMap.MapKey; at: Point; size: number }> = [];
	const seen = new Uint8Array(size);
	for (let first = 0; first < size; first++) {
		if (!flagged[first] || seen[first]) continue;

		const stack = [first];
		seen[first] = 1;
		let count = 0;
		let sumX = 0;
		let sumY = 0;
		while (stack.length > 0) {
			const i = stack.pop()!;
			count++;
			sumX += i % width;
			sumY += Math.floor(i / width);
			for (const neighbour of neighboursOf(i, width, height)) {
				if (flagged[neighbour] && !seen[neighbour]) {
					seen[neighbour] = 1;
					stack.push(neighbour);
				}
			}
		}
		if (count < AUDIT_MIN_CLUSTER) continue;

		found.push({
			key,
			at: [
				Math.round(sumX / count) + cutout.x,
				Math.round(sumY / count) + cutout.y,
			],
			size: count,
		});
	}
	return found;
}

async function writeOverviews(overviewKeys: PlanMap.MapKey[]) {
	let sheet = 0;
	for (let from = 0; from < overviewKeys.length; from += OVERVIEW_PER_SHEET) {
		const tiles: OverlayOptions[] = [];
		for (const [index, key] of overviewKeys
			.slice(from, from + OVERVIEW_PER_SHEET)
			.entries()) {
			const label = `<svg xmlns="http://www.w3.org/2000/svg" width="${MAP_SIZE.width}" height="${MAP_SIZE.height}"><text x="20" y="80" font-size="70" font-family="sans-serif" fill="white">${key}</text></svg>`;
			const full = await sharp(await cutoutOnBackground(key))
				.composite([{ input: Buffer.from(label) }])
				.png()
				.toBuffer();
			tiles.push({
				input: await sharp(full)
					.resize(OVERVIEW_TILE.width, OVERVIEW_TILE.height)
					.png()
					.toBuffer(),
				left: (index % OVERVIEW_COLUMNS) * OVERVIEW_TILE.width,
				top: Math.floor(index / OVERVIEW_COLUMNS) * OVERVIEW_TILE.height,
			});
		}
		sheet++;
		await sharp({
			create: {
				width: OVERVIEW_COLUMNS * OVERVIEW_TILE.width,
				height:
					Math.ceil(tiles.length / OVERVIEW_COLUMNS) * OVERVIEW_TILE.height,
				channels: 3,
				background: "#000",
			},
		})
			.composite(tiles)
			.png()
			.toFile(join(OUTPUT_DIR, `overview-${sheet}.png`));
	}
	return sheet;
}

/** The shape after each stage of the detection around a point, outside it tinted red. */
async function writeTrace(option: string, path: string) {
	const [key, at] = option.split(":");
	const [x, y] = at.split(",").map(Number);
	if (!PlanMap.parseKey(key)) throw new Error(`Not a map key: ${key}`);

	const shapes: Array<[string, Uint8Array]> = [];
	await outlineOf(rendersDir!, key as PlanMap.MapKey, {
		onStage: (stage, shape) => shapes.push([stage, Uint8Array.from(shape)]),
	});
	const render = await sharp(
		join(rendersDir!, renderFileName(key as PlanMap.MapKey)),
	)
		.removeAlpha()
		.raw()
		.toBuffer();

	const left = Math.round(
		Math.min(Math.max(x - SPOT_SIZE / 2, 0), MAP_SIZE.width - SPOT_SIZE),
	);
	const top = Math.round(
		Math.min(Math.max(y - SPOT_SIZE / 2, 0), MAP_SIZE.height - SPOT_SIZE),
	);
	const tile = SPOT_SIZE * SPOT_ZOOM;
	const tiles: OverlayOptions[] = [];
	for (const [index, [stage, shape]] of shapes.entries()) {
		const pixels = Buffer.alloc(SPOT_SIZE * SPOT_SIZE * 3);
		for (let row = 0; row < SPOT_SIZE; row++) {
			for (let column = 0; column < SPOT_SIZE; column++) {
				const i = (top + row) * MAP_SIZE.width + left + column;
				const o = (row * SPOT_SIZE + column) * 3;
				for (let channel = 0; channel < 3; channel++) {
					const value = render[i * 3 + channel];
					pixels[o + channel] = shape[i]
						? value
						: Math.round(value * 0.3 + (channel === 0 ? 120 : 0));
				}
			}
		}
		const label = `<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${tile}"><text x="3" y="12" font-size="11" font-family="sans-serif" fill="yellow" stroke="black" stroke-width="0.4">${escapeXml(stage)}</text></svg>`;
		tiles.push({
			input: await sharp(pixels, {
				raw: { width: SPOT_SIZE, height: SPOT_SIZE, channels: 3 },
			})
				.resize(tile, tile, { kernel: "nearest" })
				.composite([{ input: Buffer.from(label) }])
				.png()
				.toBuffer(),
			left: index * (tile + 4),
			top: 0,
		});
	}

	await sharp({
		create: {
			width: DETECTION_STAGES.length * (tile + 4),
			height: tile,
			channels: 3,
			background: "#000",
		},
	})
		.composite(tiles)
		.png()
		.toFile(path);
}

function optionOf(name: string) {
	const prefix = `--${name}=`;
	return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function escapeXml(text: string) {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
}
