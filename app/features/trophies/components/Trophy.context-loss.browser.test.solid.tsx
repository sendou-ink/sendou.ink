// twin-of: Trophy.context-loss.browser.test.tsx@894e2ff46512
import { describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render.solid";
import { compressTrophyModel } from "../trophies-utils";
import { Trophy, TrophyContextProvider } from "./Trophy";

const created = vi.hoisted(() => ({
	contexts: [] as Array<{ canvas: EventTarget }>,
	viewers: [] as Array<{ context: unknown; disposed: boolean }>,
}));

vi.mock("picocad2-web", () => ({
	PicoCAD2Context: class {
		canvas = new EventTarget();
		gl = { isContextLost: () => false };
		stats = {};
		constructor() {
			created.contexts.push(this);
		}
		dispose() {}
	},
	PicoCAD2Viewer: class {
		context: unknown;
		disposed = false;
		animation = { setTime() {} };
		constructor({ context }: { context: unknown }) {
			this.context = context;
			created.viewers.push(this);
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
		enableCameraControls() {}
		dispose() {
			this.disposed = true;
		}
	},
}));

vi.mock("~/features/theme/core/provider", () => ({
	useTheme: () => ({ userTheme: () => "auto", htmlThemeClass: () => "" }),
}));

const MODEL = compressTrophyModel("{}");
const UNSUPPORTED_LABEL =
	"Your browser can't display trophies. Check that hardware acceleration and WebGL are turned on.";

const latestContext = () => created.contexts.at(-1)!;
const loseLatestContext = () =>
	latestContext().canvas.dispatchEvent(new Event("webglcontextlost"));
const liveViewersOn = (context: unknown) =>
	created.viewers.filter(
		(viewer) => viewer.context === context && !viewer.disposed,
	);

function TwoTrophies() {
	return (
		<>
			<TrophyContextProvider>
				<Trophy model={MODEL} />
			</TrophyContextProvider>
			<Trophy model={MODEL} />
		</>
	);
}

describe("Trophy", () => {
	test("redraws every trophy on a new context after the WebGL context is lost", async () => {
		await render(() => <TwoTrophies />);
		const lostContext = latestContext();
		await expect.poll(() => liveViewersOn(lostContext)).toHaveLength(2);

		loseLatestContext();

		await expect.poll(() => created.contexts.length).toBeGreaterThan(1);
		expect(latestContext()).not.toBe(lostContext);
		await expect.poll(() => liveViewersOn(latestContext())).toHaveLength(2);
		expect(liveViewersOn(lostContext)).toHaveLength(0);
	});

	test("shows the placeholder once the context keeps getting lost", async () => {
		const screen = await render(() => <TwoTrophies />);

		for (let i = 0; i < 5; i++) {
			const contextCount = created.contexts.length;
			loseLatestContext();
			await new Promise((resolve) => setTimeout(resolve, 50));
			if (created.contexts.length === contextCount) break;
		}

		await expect
			.poll(() => screen.getByRole("img", { name: UNSUPPORTED_LABEL }).all())
			.toHaveLength(2);
		expect(screen.container.querySelector("canvas")).toBeNull();
	});
});
