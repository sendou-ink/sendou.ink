// twin-of: Trophy.preview-cache.browser.test.tsx@fe7a6fd68698
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render.solid";
import { compressTrophyModel } from "../trophies-utils";
import { clearTrophyPreviews } from "../trophy-preview-cache";
import { Trophy, TrophyContextProvider } from "./Trophy";

const viewers = vi.hoisted(() => ({
	created: 0,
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
		canvas: HTMLCanvasElement;
		animation = { setTime() {} };
		constructor({ canvas }: { canvas: HTMLCanvasElement }) {
			this.canvas = canvas;
			viewers.created++;
		}
		setState() {}
		setResolution() {}
		whenReady() {
			return viewers.ready;
		}
		draw() {
			this.canvas.width = 512;
			this.canvas.height = 512;
			const ctx = this.canvas.getContext("2d")!;
			ctx.fillStyle = "gold";
			ctx.fillRect(128, 128, 256, 256);
			return true;
		}
		startRenderLoop() {}
		stopRenderLoop() {}
		enableCameraControls() {}
		dispose() {}
	},
}));

vi.mock("~/features/theme/core/provider", () => ({
	useTheme: () => ({ userTheme: () => "dark", htmlThemeClass: () => "dark" }),
}));

const MODEL = compressTrophyModel('{"test":"preview-cache"}');

const cachedImage = (container: HTMLElement) =>
	container.querySelector<HTMLImageElement>('img[src^="blob:"]');

async function drawOnce() {
	const screen = await render(() => (
		<TrophyContextProvider>
			<Trophy model={MODEL} preview />
		</TrophyContextProvider>
	));
	await expect.poll(() => cachedImage(screen.container)).not.toBeNull();
	await screen.unmount();
}

describe("Trophy", () => {
	beforeEach(async () => {
		await clearTrophyPreviews();
		viewers.created = 0;
		viewers.ready = Promise.resolve();
	});

	test("shows the image of an earlier draw instead of building a viewer again", async () => {
		await drawOnce();
		expect(viewers.created).toBe(1);

		const screen = await render(() => (
			<TrophyContextProvider>
				<Trophy model={MODEL} preview />
			</TrophyContextProvider>
		));

		await expect.poll(() => cachedImage(screen.container)).not.toBeNull();
		expect(screen.container.querySelector("canvas")).toBeNull();
		expect(viewers.created).toBe(1);
	});

	test("shows the image saved on an earlier visit", async () => {
		await drawOnce();
		await expect
			.poll(
				async () =>
					(await (await caches.open("trophy-previews-v1")).keys()).length,
			)
			.toBe(1);
		await clearTrophyPreviews({ keepPersisted: true });

		const screen = await render(() => <Trophy model={MODEL} preview />);

		await expect.poll(() => cachedImage(screen.container)).not.toBeNull();
		expect(viewers.created).toBe(1);
	});

	test("draws a different color scheme on its own", async () => {
		await drawOnce();

		await render(() => <Trophy model={MODEL} preview colorScheme="light" />);

		await expect.poll(() => viewers.created).toBe(2);
	});

	test("shows the image of an animated trophy until its viewer has drawn", async () => {
		await drawOnce();
		let viewerReady = () => {};
		viewers.ready = new Promise((resolve) => {
			viewerReady = resolve;
		});

		const screen = await render(() => <Trophy model={MODEL} />);

		await expect.poll(() => cachedImage(screen.container)).not.toBeNull();
		await expect.poll(() => viewers.created).toBe(2);
		expect(screen.container.querySelector("canvas")).not.toBeNull();

		viewerReady();

		await expect.poll(() => cachedImage(screen.container)).toBeNull();
		expect(screen.container.querySelector("canvas")).not.toBeNull();
	});
});
