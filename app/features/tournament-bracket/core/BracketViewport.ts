/**
 * How an elimination bracket is framed on the screen: the zoom it opens at to fit its box, keeping the
 * point under the pointer still while zooming, and what to bring into view first (the viewer's own
 * match, otherwise the rounds being played).
 */
import { clamp } from "remeda";
import type { MatchData } from "./engine/types";

/** @internal */
export const MIN_ZOOM = 0.3;
/** @internal */
export const MAX_ZOOM = 1.5;
/** What the zoom buttons step through, 100% always among them. */
const ZOOM_STEPS = [MIN_ZOOM, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, MAX_ZOOM];
/** Below this the bracket opens at 100% around its focus instead of zoomed out to fit, the text getting too small to read. */
export const MIN_FIT_ZOOM = 0.6;

interface Size {
	width: number;
	height: number;
}

interface Point {
	x: number;
	y: number;
}

/**
 * The zoom at which the bracket's content (measured at 100%) fits in its box, never above 100%.
 * Not clamped to {@link MIN_FIT_ZOOM}, the caller decides what to do with a bracket too big to fit readably.
 */
export function fitZoom({ content, box }: { content: Size; box: Size }) {
	if (content.width <= 0 || content.height <= 0) return 1;

	return Math.min(1, box.width / content.width, box.height / content.height);
}

/** Keeps a zoom level within {@link MIN_ZOOM} and {@link MAX_ZOOM}. */
export function clampZoom(zoom: number) {
	return clamp(zoom, { min: MIN_ZOOM, max: MAX_ZOOM });
}

/**
 * The zoom one step in or out from `zoom` (which can be between steps after fitting or pinching), stopping at
 * {@link MIN_ZOOM} and {@link MAX_ZOOM}. The steps include 100%, so stepping always lands back on it.
 */
export function steppedZoom(zoom: number, direction: "in" | "out") {
	const tolerance = 0.005;

	if (direction === "in") {
		return ZOOM_STEPS.find((step) => step > zoom + tolerance) ?? MAX_ZOOM;
	}

	return ZOOM_STEPS.findLast((step) => step < zoom - tolerance) ?? MIN_ZOOM;
}

/**
 * Scroll position after zooming from `zoom` to `nextZoom` so that the content under `anchor`
 * (relative to the box's top left corner) stays put. `contentOffset` is where the zoomed content starts
 * within the scrolled area, i.e. the box's padding.
 */
export function scrollAfterZoom({
	zoom,
	nextZoom,
	scroll,
	anchor,
	contentOffset,
}: {
	zoom: number;
	nextZoom: number;
	scroll: { left: number; top: number };
	anchor: Point;
	contentOffset: Point;
}) {
	const contentX = (scroll.left + anchor.x - contentOffset.x) / zoom;
	const contentY = (scroll.top + anchor.y - contentOffset.y) / zoom;

	return {
		left: Math.max(0, contentX * nextZoom + contentOffset.x - anchor.x),
		top: Math.max(0, contentY * nextZoom + contentOffset.y - anchor.y),
	};
}

/**
 * What of the bracket matters most to the viewer: the first match of their team still to be played
 * (`ownMatch`) and the rounds with a match being played right now, in the order given.
 *
 * @param roundIds Rounds to consider in the order they are shown.
 * @param teamId The viewer's team, `null` for spectators.
 */
export function focus({
	roundIds,
	matches,
	teamId,
}: {
	roundIds: number[];
	matches: Array<
		Pick<MatchData, "id" | "roundId" | "opponent1" | "opponent2" | "winnerSide">
	>;
	teamId: number | null;
}): {
	ownMatch: { id: number; roundId: number } | null;
	liveRoundIds: number[];
} {
	const roundOrder = new Map(roundIds.map((roundId, idx) => [roundId, idx]));
	const shownMatches = matches
		.filter((match) => roundOrder.has(match.roundId))
		.sort(
			(a, b) =>
				roundOrder.get(a.roundId)! - roundOrder.get(b.roundId)! || a.id - b.id,
		);

	const ownMatch =
		teamId === null
			? undefined
			: shownMatches.find(
					(match) =>
						!match.winnerSide &&
						(match.opponent1?.id === teamId || match.opponent2?.id === teamId),
				);

	const liveRoundIds = roundIds.filter((roundId) =>
		shownMatches.some((match) => match.roundId === roundId && isLive(match)),
	);

	return {
		ownMatch: ownMatch ? { id: ownMatch.id, roundId: ownMatch.roundId } : null,
		liveRoundIds,
	};
}

function isLive(
	match: Pick<MatchData, "opponent1" | "opponent2" | "winnerSide">,
) {
	return Boolean(
		match.opponent1?.id && match.opponent2?.id && !match.winnerSide,
	);
}
