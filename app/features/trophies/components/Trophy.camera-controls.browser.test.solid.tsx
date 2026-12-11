// twin-of: Trophy.camera-controls.browser.test.tsx@9683d77575b3
import { createSignal, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "~/utils/test-render.solid";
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
	useTheme: () => ({ userTheme: () => "auto", htmlThemeClass: () => "" }),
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
		const screen = await render(() => <Trophy model={MODEL} />);

		await expect.poll(() => liveViewer()?.enableCameraControls).toBeCalled();
		await expect
			.element(screen.getByRole("button", { name: ROTATE_LABEL }))
			.not.toBeInTheDocument();
	});

	test("leaves camera controls off on a touch screen until the rotate button is pressed", async () => {
		isCoarsePointer = true;
		const screen = await render(() => <Trophy model={MODEL} />);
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
		const [colorScheme, setColorScheme] = createSignal<"dark" | "light">(
			"dark",
		);
		const screen = await render(() => (
			<Trophy model={MODEL} colorScheme={colorScheme()} />
		));
		const button = screen.getByRole("button", { name: ROTATE_LABEL });
		await button.click();
		await expect.element(button).toHaveAttribute("aria-pressed", "true");
		const firstViewer = liveViewer();

		setColorScheme("light");
		flush();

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
			const screen = await render(() => <Trophy model={MODEL} {...props} />);

			await expect.poll(() => viewers.length).toBeGreaterThan(0);
			await expect
				.element(screen.getByRole("button", { name: ROTATE_LABEL }))
				.not.toBeInTheDocument();
			for (const viewer of viewers) {
				expect(viewer.enableCameraControls).not.toBeCalled();
			}
		},
	);

	test("with liveOnInteract on a mouse, stays a preview until hovered", async () => {
		// keeps the trophy away from where an earlier test left the pointer
		const screen = await render(() => (
			<>
				<div style={{ height: "400px" }} />
				<Trophy model={MODEL} liveOnInteract />
			</>
		));

		await expect.poll(() => viewers.length).toBeGreaterThan(0);
		await expect
			.element(screen.getByRole("button", { name: ROTATE_LABEL }))
			.not.toBeInTheDocument();
		expect(cameraControlsEnabledCount()).toBe(0);

		await userEvent.hover(screen.container.querySelector("[aria-busy]")!);

		await expect.poll(cameraControlsEnabledCount).toBeGreaterThan(0);
	});

	test("with liveOnInteract on a touch screen, stays a preview until the rotate button is pressed", async () => {
		isCoarsePointer = true;
		const screen = await render(() => <Trophy model={MODEL} liveOnInteract />);
		const button = screen.getByRole("button", { name: ROTATE_LABEL });

		await expect.element(button).toHaveAttribute("aria-pressed", "false");
		expect(cameraControlsEnabledCount()).toBe(0);

		await button.click();

		await expect.element(button).toHaveAttribute("aria-pressed", "true");
		await expect.poll(cameraControlsEnabledCount).toBeGreaterThan(0);
	});
});

function liveViewer() {
	return viewers.findLast((viewer) => !viewer.disposed);
}

function cameraControlsEnabledCount() {
	return viewers.filter(
		(viewer) => viewer.enableCameraControls.mock.calls.length > 0,
	).length;
}
