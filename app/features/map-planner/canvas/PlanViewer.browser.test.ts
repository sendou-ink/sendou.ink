import { afterEach, describe, expect, test, vi } from "vitest";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEncoding from "../core/PlanEncoding";
import * as PlanPlayback from "../core/PlanPlayback";
import { planOf } from "../tests/fixtures";
import * as PlanViewer from "./PlanViewer";

/** A map without a cutout shows its MINI render, which the tests don't fetch. */
vi.mock("../map-cutouts.json", () => ({ default: {} }));
vi.mock("~/utils/urls", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/utils/urls")>()),
	stageMinimapImageUrlWithEnding: () =>
		"data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
}));

const MAP = { stageId: 0, mode: "TW" } as const;
const RECTANGLE: PlanDocument.PlanDrawing = {
	id: "rect",
	type: "rectangle",
	color: "#ffffff",
	size: "M",
	from: [200, 200],
	to: [1400, 800],
};

/** Plans of one tab each, as a map note's: one with nothing drawn on it, then one with a rectangle. */
const plans = () => {
	const drawnOn = PlanDocument.empty(MAP);
	drawnOn.drawings = [RECTANGLE];

	return [PlanDocument.empty(MAP), drawnOn].map((board) =>
		PlanEncoding.encode(planOf(board)),
	);
};

let cleanup: (() => void) | null = null;

afterEach(() => {
	cleanup?.();
	cleanup = null;
	vi.restoreAllMocks();
});

function setUp({
	plansShown = plans(),
	isShown = true,
}: {
	plansShown?: string[];
	isShown?: boolean;
} = {}) {
	const container = document.createElement("div");
	Object.assign(container.style, {
		width: "320px",
		height: "320px",
		display: isShown ? "block" : "none",
	});
	document.body.append(container);
	cleanup = () => container.remove();

	const playback = PlanPlayback.create({ tabCount: plansShown.length });
	const viewer = PlanViewer.create({
		container,
		plans: plansShown,
		playback,
	});
	cleanup = () => {
		viewer.destroy();
		container.remove();
	};

	return { container, playback, viewer };
}

/** How much of the canvas is drawn on, over all its layers. */
function drawnPixels(container: HTMLElement) {
	let drawn = 0;
	for (const canvas of container.querySelectorAll("canvas")) {
		const { data } = canvas
			.getContext("2d")!
			.getImageData(0, 0, canvas.width, canvas.height);
		for (let alpha = 3; alpha < data.length; alpha += 4) {
			if (data[alpha] > 0) drawn++;
		}
	}

	return drawn;
}

const hasCanvas = (container: HTMLElement) =>
	container.querySelector("canvas") !== null;

describe("PlanViewer.create", () => {
	test("draws the plan and lets the playback run once on screen", async () => {
		const { container, playback } = setUp();

		expect(hasCanvas(container)).toBe(false);
		await vi.waitFor(() => expect(hasCanvas(container)).toBe(true));
		expect(playback.getState().isRunning).toBe(true);
	});

	test("shows the tab the playback is on", async () => {
		const { container, playback } = setUp();
		await vi.waitFor(() => expect(hasCanvas(container)).toBe(true));
		const drawnOnFirstTab = drawnPixels(container);

		playback.hold(1);

		await vi.waitFor(() =>
			expect(drawnPixels(container)).toBeGreaterThan(drawnOnFirstTab + 100),
		);
	});

	test("waits without a canvas while its container isn't on screen", async () => {
		const { container, playback } = setUp({ isShown: false });
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(hasCanvas(container)).toBe(false);
		expect(playback.getState().isRunning).toBe(false);

		container.style.display = "block";
		await vi.waitFor(() => expect(hasCanvas(container)).toBe(true));
		expect(playback.getState().isRunning).toBe(true);

		container.style.display = "none";
		await vi.waitFor(() => expect(hasCanvas(container)).toBe(false));
		expect(playback.getState().isRunning).toBe(false);
	});

	test("leaves the page's keys and presses alone", async () => {
		const { container } = setUp();
		await vi.waitFor(() => expect(hasCanvas(container)).toBe(true));
		const space = new KeyboardEvent("keydown", {
			key: " ",
			code: "Space",
			bubbles: true,
			cancelable: true,
		});

		document.body.dispatchEvent(space);

		expect(space.defaultPrevented).toBe(false);
		expect(getComputedStyle(container).pointerEvents).toBe("none");
	});

	test("holds the first tab for a user who asked for reduced motion", () => {
		vi.spyOn(window, "matchMedia").mockReturnValue({
			matches: true,
		} as MediaQueryList);

		const { playback } = setUp();

		expect(playback.getState()).toMatchObject({
			tabIndex: 0,
			isPlaying: false,
		});
	});

	test("throws when a plan can't be read", () => {
		expect(() => setUp({ plansShown: [...plans(), "{}"] })).toThrow();
	});
});

describe("PlanViewer.destroy", () => {
	test("takes the canvas away and leaves the playback waiting", async () => {
		const { container, playback, viewer } = setUp();
		await vi.waitFor(() => expect(hasCanvas(container)).toBe(true));

		viewer.destroy();

		expect(hasCanvas(container)).toBe(false);
		expect(playback.getState().isRunning).toBe(false);
	});
});
