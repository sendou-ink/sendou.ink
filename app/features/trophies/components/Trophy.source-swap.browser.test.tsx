import { createMemo, createSignal, flush } from "solid-js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render";
import { compressTrophyModel } from "../trophies-utils";
import { clearTrophyPreviews } from "../trophy-preview-cache";
import { Trophy, TrophyContextProvider } from "./Trophy";

const viewers = vi.hoisted(() => ({
	states: [] as unknown[],
	ready: Promise.resolve(),
}));

vi.mock("picocad2-web", () => ({
	PicoCAD2Context: class {
		canvas = new EventTarget();
		gl = { isContextLost: () => false };
		stats = {};
		dispose() {}
	},
	PicoCAD2Viewer: class {
		animation = { setTime() {} };
		setState(state: unknown) {
			viewers.states.push(state);
		}
		setResolution() {}
		whenReady() {
			return viewers.ready;
		}
		draw() {
			return true;
		}
		startRenderLoop() {}
		stopRenderLoop() {}
		enableCameraControls() {}
		disableCameraControls() {}
		dispose() {}
	},
}));

vi.mock("~/features/theme/core/provider", () => ({
	useTheme: () => ({ userTheme: () => "dark", htmlThemeClass: () => "dark" }),
}));

const OLD = { test: "old" };
const NEW = { test: "new" };

async function renderSwappable() {
	const [model, setModel] = createSignal(
		compressTrophyModel(JSON.stringify(OLD)),
	);
	const screen = await render(() => (
		<TrophyContextProvider>
			<Trophy model={model()} />
		</TrophyContextProvider>
	));

	return {
		screen,
		swap: () => {
			setModel(compressTrophyModel(JSON.stringify(NEW)));
			flush();
		},
	};
}

const container = (element: HTMLElement) =>
	element.querySelector("[aria-busy]");

describe("Trophy", () => {
	beforeEach(async () => {
		await clearTrophyPreviews();
		viewers.states = [];
		viewers.ready = Promise.resolve();
	});

	test("fades a drawn trophy out before showing the new one", async () => {
		const { screen, swap } = await renderSwappable();
		await expect
			.poll(() => container(screen.container)?.getAttribute("aria-busy"))
			.toBe("false");

		swap();
		expect(container(screen.container)?.getAttribute("aria-busy")).toBe("true");
		expect(viewers.states).toEqual([OLD]);

		screen.container
			.querySelector("canvas")!
			.dispatchEvent(new TransitionEvent("transitionend", { bubbles: true }));

		await expect.poll(() => viewers.states).toEqual([OLD, NEW]);
		await expect
			.poll(() => container(screen.container)?.getAttribute("aria-busy"))
			.toBe("false");
	});

	test("stays drawn when its data is refetched unchanged", async () => {
		const model = compressTrophyModel(JSON.stringify(OLD));
		const [refetches, setRefetches] = createSignal(0);
		const data = () => (refetches() === 0 ? model : Promise.resolve(model));
		const screen = await render(() => {
			const loaded = createMemo(data);

			return (
				<TrophyContextProvider>
					<Trophy model={loaded()} />
				</TrophyContextProvider>
			);
		});
		await expect
			.poll(() => container(screen.container)?.getAttribute("aria-busy"))
			.toBe("false");

		setRefetches(1);
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(container(screen.container)?.getAttribute("aria-busy")).toBe(
			"false",
		);
	});

	test("shows the new trophy right away when the old one wasn't drawn yet", async () => {
		viewers.ready = new Promise(() => {});
		const { swap } = await renderSwappable();
		await expect.poll(() => viewers.states).toEqual([OLD]);

		swap();

		await expect.poll(() => viewers.states).toEqual([OLD, NEW]);
	});
});
