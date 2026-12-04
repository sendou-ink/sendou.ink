import { describe, expect, test } from "vitest";
import * as BracketViewport from "./BracketViewport";

describe("BracketViewport.fitZoom", () => {
	test.each([
		{
			why: "content smaller than the box stays at 100%",
			content: { width: 500, height: 300 },
			box: { width: 1000, height: 800 },
			expected: 1,
		},
		{
			why: "too wide content is limited by width",
			content: { width: 2000, height: 400 },
			box: { width: 1000, height: 800 },
			expected: 0.5,
		},
		{
			why: "too tall content is limited by height",
			content: { width: 800, height: 1600 },
			box: { width: 1000, height: 800 },
			expected: 0.5,
		},
		{
			why: "the tighter of the two wins",
			content: { width: 2000, height: 4000 },
			box: { width: 1000, height: 800 },
			expected: 0.2,
		},
		{
			why: "unmeasured content stays at 100%",
			content: { width: 0, height: 0 },
			box: { width: 1000, height: 800 },
			expected: 1,
		},
	])("$why", ({ content, box, expected }) => {
		expect(BracketViewport.fitZoom({ content, box })).toBe(expected);
	});
});

describe("BracketViewport.clampZoom", () => {
	test.each([
		{ why: "within range is kept", zoom: 0.8333, expected: 0.8333 },
		{ why: "too small", zoom: 0.01, expected: BracketViewport.MIN_ZOOM },
		{ why: "too big", zoom: 4, expected: BracketViewport.MAX_ZOOM },
	])("$why", ({ zoom, expected }) => {
		expect(BracketViewport.clampZoom(zoom)).toBe(expected);
	});
});

describe("BracketViewport.steppedZoom", () => {
	test.each([
		{
			why: "in from a fitted zoom lands on the next step",
			zoom: 0.31,
			direction: "in",
			expected: 0.5,
		},
		{
			why: "in from just under 100% lands on 100%",
			zoom: 0.95,
			direction: "in",
			expected: 1,
		},
		{
			why: "out from just over 100% lands on 100%",
			zoom: 1.04,
			direction: "out",
			expected: 1,
		},
		{
			why: "out from 100% goes a step down",
			zoom: 1,
			direction: "out",
			expected: 0.9,
		},
		{
			why: "in from a step goes to the next one",
			zoom: 0.67,
			direction: "in",
			expected: 0.8,
		},
		{
			why: "in at the maximum stays there",
			zoom: BracketViewport.MAX_ZOOM,
			direction: "in",
			expected: BracketViewport.MAX_ZOOM,
		},
		{
			why: "out at the minimum stays there",
			zoom: BracketViewport.MIN_ZOOM,
			direction: "out",
			expected: BracketViewport.MIN_ZOOM,
		},
	] as const)("$why", ({ zoom, direction, expected }) => {
		expect(BracketViewport.steppedZoom(zoom, direction)).toBe(expected);
	});
});

describe("BracketViewport.scrollAfterZoom", () => {
	test("keeps the content under the anchor in place", () => {
		const contentOffset = { x: 24, y: 16 };
		const anchor = { x: 300, y: 200 };
		const scroll = { left: 100, top: 50 };

		const next = BracketViewport.scrollAfterZoom({
			zoom: 1,
			nextZoom: 2,
			scroll,
			anchor,
			contentOffset,
		});

		const contentPointBefore = {
			x: (scroll.left + anchor.x - contentOffset.x) / 1,
			y: (scroll.top + anchor.y - contentOffset.y) / 1,
		};
		const contentPointAfter = {
			x: (next.left + anchor.x - contentOffset.x) / 2,
			y: (next.top + anchor.y - contentOffset.y) / 2,
		};
		expect(contentPointAfter).toEqual(contentPointBefore);
	});

	test("never scrolls before the start", () => {
		expect(
			BracketViewport.scrollAfterZoom({
				zoom: 2,
				nextZoom: 0.5,
				scroll: { left: 10, top: 10 },
				anchor: { x: 100, y: 100 },
				contentOffset: { x: 24, y: 16 },
			}),
		).toEqual({ left: 0, top: 0 });
	});
});

describe("BracketViewport.focus", () => {
	const team = (id: number) => ({ id });
	const matches = [
		{
			id: 1,
			roundId: 10,
			opponent1: team(1),
			opponent2: team(2),
			winnerSide: "opponent1" as const,
		},
		{
			id: 2,
			roundId: 10,
			opponent1: team(3),
			opponent2: team(4),
			winnerSide: null,
		},
		{
			id: 3,
			roundId: 11,
			opponent1: team(1),
			opponent2: { id: null },
			winnerSide: null,
		},
		{
			id: 4,
			roundId: 20,
			opponent1: team(2),
			opponent2: team(5),
			winnerSide: null,
		},
	];

	test("finds the viewer's first match still to be played", () => {
		expect(
			BracketViewport.focus({ roundIds: [10, 11, 20], matches, teamId: 1 })
				.ownMatch,
		).toEqual({ id: 3, roundId: 11 });
	});

	test("has no own match for spectators", () => {
		expect(
			BracketViewport.focus({ roundIds: [10, 11, 20], matches, teamId: null })
				.ownMatch,
		).toBeNull();
	});

	test("has no own match for a team done in the shown rounds", () => {
		expect(
			BracketViewport.focus({ roundIds: [10, 11], matches, teamId: 2 })
				.ownMatch,
		).toBeNull();
	});

	test("lists the rounds with a match being played, in the given order", () => {
		expect(
			BracketViewport.focus({ roundIds: [20, 10, 11], matches, teamId: null })
				.liveRoundIds,
		).toEqual([20, 10]);
	});
});
