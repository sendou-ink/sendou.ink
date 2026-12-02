/**
 * The Tower Control tower's track on a map and the count the game shows along it. Read out of
 * the game's code (12.0.0): the 100 a team starts with are split between its checkpoints, each
 * worth its gauge and counted down only while the tower stands at it, and the track, which gets
 * the rest spread over its length. So the count is not the share of the way left: a checkpoint is
 * reached at one count and left at another.
 *
 * A map's data file has each team's way from the start to the goal it pushes to. Here the two are
 * one track, a place on it being a fraction: 0 at the goal in team A's base, 1 at the goal in team
 * B's, the start in between.
 */

import * as MapProjection from "./MapProjection";
import type { Point, TeamIndex } from "./PlanDocument";
import type { MapData } from "./PlanMap";

type WorldPoint = MapProjection.WorldPoint;

/** The tower's ways of a map as its data file holds them. */
export type MapTowerData = NonNullable<MapData["tower"]>;

/** A checkpoint of a {@link Track}. */
interface TrackCheckpoint {
	/** What plans know it by: the team pushing through it and its place on that team's way, `0-1` being team A's second. */
	id: string;
	/** The team that has to clear it. */
	team: TeamIndex;
	/** Where on the track it is. */
	fraction: number;
	/** The team's count when the tower arrives, and once the checkpoint is cleared. */
	countOnArrival: number;
	countOnceCleared: number;
}

/** The whole track of a map, see {@link trackOf}. */
export interface Track {
	/** World positions from the goal in team A's base to the goal in team B's. */
	points: WorldPoint[];
	/** How far along the track each point is, the last being the track's length. */
	distances: number[];
	/** Where the tower starts. */
	startFraction: number;
	checkpoints: TrackCheckpoint[];
	/** Per team, the count's steps along its way, see {@link countsAt}. */
	stretches: [Stretch[], Stretch[]];
}

/** A piece of a team's way over which its progress, 0 to 100, grows evenly: between distances from the start. */
interface Stretch {
	from: number;
	to: number;
	progressFrom: number;
	progressTo: number;
}

const FULL_COUNT = 100;
/** A place this near a checkpoint, as a fraction of the track, is at it: plans store the tower's place to three decimals. */
const AT_CHECKPOINT = 0.0006;
/** The game measures how far along its way a checkpoint is to this many decimals. */
const SHARE_DECIMALS = 4;

/** The map's track with its checkpoints and what the count needs worked out once. */
export function trackOf(data: MapTowerData): Track {
	// team B pushes to the goal in team A's base: its way backwards, then team A's
	const points = [...data[1].path].reverse().concat(data[0].path.slice(1));
	const distances = [0];
	for (let index = 1; index < points.length; index++) {
		distances.push(
			distances[index - 1] + distanceBetween(points[index - 1], points[index]),
		);
	}
	const total = distances[distances.length - 1];
	const start = distances[data[1].path.length - 1];

	const checkpoints: TrackCheckpoint[] = [];
	const stretches: Track["stretches"] = [[], []];
	for (const team of [0, 1] as const) {
		const way = wayOf(data[team]);
		let progress = 0;
		let from = 0;
		let hpBefore = 0;
		const rest =
			FULL_COUNT - way.checkpoints.reduce((sum, { hp }) => sum + hp, 0);
		for (const [index, checkpoint] of way.checkpoints.entries()) {
			const share =
				Math.floor((checkpoint.distance / way.length) * 10 ** SHARE_DECIMALS) /
				10 ** SHARE_DECIMALS;
			// every checkpoint is at least one count past the one before
			const onArrival = Math.min(
				Math.max(hpBefore + Math.round(rest * share), progress + 1),
				FULL_COUNT,
			);
			stretches[team].push({
				from,
				to: checkpoint.distance,
				progressFrom: progress,
				progressTo: onArrival,
			});
			checkpoints.push({
				id: `${team}-${index}`,
				team,
				fraction:
					(team === 0
						? start + checkpoint.distance
						: start - checkpoint.distance) / total,
				countOnArrival: FULL_COUNT - onArrival,
				countOnceCleared: FULL_COUNT - onArrival - checkpoint.hp,
			});
			progress = onArrival + checkpoint.hp;
			from = checkpoint.distance;
			hpBefore += checkpoint.hp;
		}
		stretches[team].push({
			from,
			to: way.length,
			progressFrom: progress,
			progressTo: FULL_COUNT,
		});
	}

	return {
		points,
		distances,
		startFraction: start / total,
		checkpoints,
		stretches,
	};
}

/** The world position of a place on the track. */
export function positionAt(track: Track, fraction: number): WorldPoint {
	const { points, distances } = track;
	const along = clamped(fraction) * distances[distances.length - 1];
	const next = Math.max(
		1,
		distances.findIndex((distance) => distance >= along),
	);
	const length = distances[next] - distances[next - 1];
	const share = length === 0 ? 0 : (along - distances[next - 1]) / length;

	return points[next - 1].map(
		(value, axis) => value + (points[next][axis] - value) * share,
	) as WorldPoint;
}

/** The place on the track nearest to a point of the map, as the map's projection shows the track. */
export function fractionNear(
	track: Track,
	projection: MapProjection.Projection,
	[x, y]: Point,
) {
	const { points, distances } = track;
	const drawn = points.map((point) =>
		MapProjection.toRender(projection, point),
	);
	let nearest = { distance: Number.POSITIVE_INFINITY, along: 0 };
	for (let index = 1; index < drawn.length; index++) {
		const [fromX, fromY] = drawn[index - 1];
		const [toX, toY] = drawn[index];
		const lengthSquared = (toX - fromX) ** 2 + (toY - fromY) ** 2;
		const share =
			lengthSquared === 0
				? 0
				: clamped(
						((x - fromX) * (toX - fromX) + (y - fromY) * (toY - fromY)) /
							lengthSquared,
					);
		const distance = Math.hypot(
			x - (fromX + (toX - fromX) * share),
			y - (fromY + (toY - fromY) * share),
		);
		if (distance < nearest.distance) {
			nearest = {
				distance,
				along:
					distances[index - 1] +
					(distances[index] - distances[index - 1]) * share,
			};
		}
	}

	return nearest.along / distances[distances.length - 1];
}

/**
 * Each team's count with the tower at the place: the team pushing there has what its way counts,
 * the other one the full count. At a checkpoint the count is the one on arrival unless
 * `clearedCheckpoints` has it, past it the checkpoint is behind the tower either way. The game
 * shows a team's lowest count so far, this is the one of the place alone.
 */
export function countsAt(
	track: Track,
	fraction: number,
	clearedCheckpoints: readonly string[] = [],
): [number, number] {
	const total = track.distances[track.distances.length - 1];
	const fromStart = (clamped(fraction) - track.startFraction) * total;

	return [0, 1].map((team) => {
		const pushed = team === 0 ? fromStart : -fromStart;
		if (pushed <= 0) return FULL_COUNT;

		const stretches = track.stretches[team];
		const reached = stretches.findIndex(
			({ to }) => pushed <= to + AT_CHECKPOINT * total,
		);
		const index = reached < 0 ? stretches.length - 1 : reached;
		const stretch = stretches[index];
		const isAtCheckpoint =
			index < stretches.length - 1 &&
			Math.abs(pushed - stretch.to) <= AT_CHECKPOINT * total;
		if (isAtCheckpoint && clearedCheckpoints.includes(`${team}-${index}`)) {
			return FULL_COUNT - stretches[index + 1].progressFrom;
		}

		const share =
			isAtCheckpoint || stretch.to === stretch.from
				? 1
				: (pushed - stretch.from) / (stretch.to - stretch.from);
		return (
			FULL_COUNT -
			Math.floor(
				stretch.progressFrom +
					(stretch.progressTo - stretch.progressFrom) * clamped(share),
			)
		);
	}) as [number, number];
}

/**
 * The ids of the checkpoints the tower gets past when pushed from one place on the track to
 * another, `null` being where it starts: a checkpoint is only passed by the team that has to clear
 * it, on its way to its goal. Standing at one isn't being past it, nor is coming back over it.
 */
export function checkpointsPassed(
	track: Track,
	from: number | null,
	to: number | null,
) {
	const total = track.distances[track.distances.length - 1];
	/** How far the team has pushed the tower from the start, in its own direction. */
	const pushed = (place: number | null, team: TeamIndex) =>
		(clamped(place ?? track.startFraction) - track.startFraction) *
		total *
		(team === 0 ? 1 : -1);
	const isPast = (checkpoint: TrackCheckpoint, place: number | null) =>
		pushed(place, checkpoint.team) -
			pushed(checkpoint.fraction, checkpoint.team) >
		AT_CHECKPOINT * total;

	return track.checkpoints
		.filter((checkpoint) => isPast(checkpoint, to) && !isPast(checkpoint, from))
		.map(({ id }) => id);
}

/** A team's way: its length and how far along it each checkpoint is. */
function wayOf({ path, checkpoints }: MapTowerData[number]) {
	const distances = [0];
	for (let index = 1; index < path.length; index++) {
		distances.push(
			distances[index - 1] + distanceBetween(path[index - 1], path[index]),
		);
	}

	return {
		length: distances[distances.length - 1],
		checkpoints: checkpoints.map(({ point, hp }) => ({
			distance: distances[point],
			hp,
		})),
	};
}

function distanceBetween(a: WorldPoint, b: WorldPoint) {
	return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function clamped(share: number) {
	return Math.min(Math.max(share, 0), 1);
}
