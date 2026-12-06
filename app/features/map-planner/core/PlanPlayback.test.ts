import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as PlanPlayback from "./PlanPlayback";

const onScreen = (tabCount: number) => {
	const playback = PlanPlayback.create({ tabCount });
	playback.setOnScreen(true);

	return playback;
};

const shownAfter = (playback: PlanPlayback.PlanPlayback, tabs: number) => {
	vi.advanceTimersByTime(PlanPlayback.TAB_SHOWN_MS * tabs);

	return playback.getState().tabIndex;
};

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("PlanPlayback.create", () => {
	test("starts on the first tab, waiting until it is on screen", () => {
		const playback = PlanPlayback.create({ tabCount: 3 });

		expect(playback.getState()).toEqual({
			tabIndex: 0,
			isPlaying: true,
			isRunning: false,
		});
		expect(shownAfter(playback, 2)).toBe(0);
	});

	test("shows the tabs one after another and round again while on screen", () => {
		const playback = onScreen(3);

		expect(playback.getState().isRunning).toBe(true);
		expect(shownAfter(playback, 1)).toBe(1);
		expect(shownAfter(playback, 1)).toBe(2);
		expect(shownAfter(playback, 1)).toBe(0);
	});

	test("a plan of one tab has nothing to play", () => {
		const playback = onScreen(1);
		playback.play();

		expect(playback.getState()).toEqual({
			tabIndex: 0,
			isPlaying: false,
			isRunning: false,
		});
	});

	test("tells its listeners of every change until they unsubscribe", () => {
		const playback = onScreen(2);
		const listener = vi.fn();
		const unsubscribe = playback.subscribe(listener);

		vi.advanceTimersByTime(PlanPlayback.TAB_SHOWN_MS);
		expect(listener).toHaveBeenCalledTimes(1);

		unsubscribe();
		vi.advanceTimersByTime(PlanPlayback.TAB_SHOWN_MS);
		expect(listener).toHaveBeenCalledTimes(1);
	});

	test("keeps the same state object until something changes", () => {
		const playback = onScreen(2);
		const state = playback.getState();

		playback.setOnScreen(true);
		playback.play();

		expect(playback.getState()).toBe(state);
	});
});

describe("PlanPlayback.hold", () => {
	test("shows the tab and stays on it", () => {
		const playback = onScreen(3);

		playback.hold(2);

		expect(playback.getState()).toEqual({
			tabIndex: 2,
			isPlaying: false,
			isRunning: false,
		});
		expect(shownAfter(playback, 3)).toBe(2);
	});

	test.each([
		{ why: "before the first one", tabIndex: -1 },
		{ why: "after the last one", tabIndex: 3 },
	])("leaves alone a tab $why", ({ tabIndex }) => {
		const playback = onScreen(3);

		playback.hold(tabIndex);

		expect(playback.getState().isPlaying).toBe(true);
	});
});

describe("PlanPlayback.play", () => {
	test("goes on from the tab held, giving it its whole while again", () => {
		const playback = onScreen(3);
		playback.hold(1);

		playback.play();
		vi.advanceTimersByTime(PlanPlayback.TAB_SHOWN_MS - 1);
		expect(playback.getState().tabIndex).toBe(1);

		vi.advanceTimersByTime(1);
		expect(playback.getState().tabIndex).toBe(2);
	});
});

describe("PlanPlayback.setOnScreen", () => {
	test("waits on the tab shown while off screen", () => {
		const playback = onScreen(3);
		shownAfter(playback, 1);

		playback.setOnScreen(false);

		expect(playback.getState().isRunning).toBe(false);
		expect(shownAfter(playback, 2)).toBe(1);
		expect(vi.getTimerCount()).toBe(0);

		playback.setOnScreen(true);
		expect(shownAfter(playback, 1)).toBe(2);
	});

	test("a tab held stays held when back on screen", () => {
		const playback = onScreen(3);
		playback.hold(1);

		playback.setOnScreen(false);
		playback.setOnScreen(true);

		expect(shownAfter(playback, 2)).toBe(1);
	});
});
