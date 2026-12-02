import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { compressTrophyModel } from "../trophies-utils";
import { clearTrophyPreviews } from "../trophy-preview-cache";
import { Trophy } from "./Trophy";

const viewers = vi.hoisted(() => [] as FakeViewer[]);

interface FakeViewer {
	enableCameraControls: ReturnType<typeof vi.fn>;
	disableCameraControls: ReturnType<typeof vi.fn>;
	disposed: boolean;
}

vi.mock("picocad2-web", () => ({
	PicoCAD2Context: class {
		canvas = new EventTarget();
		gl = { isContextLost: () => false };
		stats = {};
		dispose() {}
	},
	PicoCAD2Viewer: class {
		animation = { loop: false, speed: 1, time: 0, setTime: () => {} };
		modelInfo = null;
		disposed = false;
		enableCameraControls = vi.fn();
		disableCameraControls = vi.fn();

		constructor() {
			viewers.push(this);
		}

		setState() {}
		setResolution() {}
		whenReady() {
			return Promise.resolve();
		}
		draw() {
			return true;
		}
		startRenderLoop() {}
		stopRenderLoop() {}
		dispose() {
			this.disposed = true;
		}
	},
}));

vi.mock("~/features/theme/core/provider", () => ({
	useTheme: () => ({ userTheme: "auto", htmlThemeClass: "" }),
}));

const MODEL = compressTrophyModel("{}");
const ROTATE_LABEL = "Rotate trophy";

let isCoarsePointer = false;

beforeEach(async () => {
	await clearTrophyPreviews();
	viewers.length = 0;
	vi.spyOn(window, "matchMedia").mockImplementation(
		(query) =>
			({
				matches: query === "(pointer: coarse)" && isCoarsePointer,
				media: query,
				addEventListener: () => {},
				removeEventListener: () => {},
			}) as unknown as MediaQueryList,
	);
});

afterEach(() => {
	isCoarsePointer = false;
	vi.restoreAllMocks();
});

describe("Trophy", () => {
	test("enables camera controls without a rotate button on a mouse", async () => {
		const screen = await render(<Trophy model={MODEL} />);

		await expect.poll(() => liveViewer()?.enableCameraControls).toBeCalled();
		await expect
			.element(screen.getByRole("button", { name: ROTATE_LABEL }))
			.not.toBeInTheDocument();
	});

	test("leaves camera controls off on a touch screen until the rotate button is pressed", async () => {
		isCoarsePointer = true;
		const screen = await render(<Trophy model={MODEL} />);
		const button = screen.getByRole("button", { name: ROTATE_LABEL });

		await expect.element(button).toHaveAttribute("aria-pressed", "false");
		expect(liveViewer()?.enableCameraControls).not.toBeCalled();

		await button.click();
		await expect.element(button).toHaveAttribute("aria-pressed", "true");
		expect(liveViewer()?.enableCameraControls).toBeCalledTimes(1);

		await button.click();
		await expect.element(button).toHaveAttribute("aria-pressed", "false");
		expect(liveViewer()?.disableCameraControls).toBeCalled();
	});

	test("keeps the rotate toggle on when the viewer is rebuilt", async () => {
		isCoarsePointer = true;
		const screen = await render(<Trophy model={MODEL} colorScheme="dark" />);
		const button = screen.getByRole("button", { name: ROTATE_LABEL });
		await button.click();
		await expect.element(button).toHaveAttribute("aria-pressed", "true");
		const firstViewer = liveViewer();

		await screen.rerender(<Trophy model={MODEL} colorScheme="light" />);

		await expect
			.poll(() => liveViewer())
			.toSatisfy((viewer) => viewer !== undefined && viewer !== firstViewer);
		expect(liveViewer()?.enableCameraControls).toBeCalled();
	});

	test.each([
		{ why: "preview", props: { preview: true } },
		{ why: "disableCameraControls", props: { disableCameraControls: true } },
	])(
		"shows no rotate button on a touch screen with $why",
		async ({ props }) => {
			isCoarsePointer = true;
			const screen = await render(<Trophy model={MODEL} {...props} />);

			await expect.poll(() => viewers.length).toBeGreaterThan(0);
			await expect
				.element(screen.getByRole("button", { name: ROTATE_LABEL }))
				.not.toBeInTheDocument();
			for (const viewer of viewers) {
				expect(viewer.enableCameraControls).not.toBeCalled();
			}
		},
	);
});

function liveViewer() {
	return viewers.findLast((viewer) => !viewer.disposed);
}
