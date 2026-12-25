import { createSignal, For } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import { Masonry } from "./Masonry";

const COLUMNS_COUNT = 3;
const LOADED_IMAGE_HEIGHT = 400;
const LOADED_IMAGE = `data:image/svg+xml,${encodeURIComponent(
	`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="${LOADED_IMAGE_HEIGHT}"></svg>`,
)}`;
const UNREACHABLE_IMAGE = "https://localhost:1/image.png";

describe("Masonry", () => {
	test("keeps columns even when the new tiles' images haven't loaded next to a loaded one", async () => {
		const [tiles, setTiles] = createSignal(["loaded"]);
		// far below the screen, where a lazy image stays unloaded
		const screen = await render(() => (
			<div style={{ "padding-top": "20000px" }}>
				<Masonry columnsCount={COLUMNS_COUNT} style={{ width: "600px" }}>
					<For each={tiles()}>
						{(tile) => (
							<div data-testid="tile">
								<img
									alt=""
									loading={tile === "loaded" ? "eager" : "lazy"}
									src={tile === "loaded" ? LOADED_IMAGE : UNREACHABLE_IMAGE}
								/>
								<div>{tile}</div>
							</div>
						)}
					</For>
				</Masonry>
			</div>
		));
		await expect
			.poll(() => screen.getByTestId("tile").element().clientHeight)
			.toBeGreaterThan(LOADED_IMAGE_HEIGHT);

		setTiles(["loaded", ...Array.from({ length: 8 }, (_, i) => `new-${i}`)]);
		await expect
			.poll(() => screen.getByTestId("tile").elements())
			.toHaveLength(9);
		await nextFrame();
		await nextFrame();

		expect(tilesPerColumn(screen.container)).toEqual([3, 3, 3]);
	});

	test("puts loaded tiles in the shortest column", async () => {
		const screen = await render(() => (
			<Masonry columnsCount={COLUMNS_COUNT} style={{ width: "600px" }}>
				<For each={[400, 20, 20, 20, 20]}>
					{(height) => (
						<div data-testid="tile" style={{ height: `${height}px` }} />
					)}
				</For>
			</Masonry>
		));

		await expect
			.poll(() => tilesPerColumn(screen.container))
			.toEqual([1, 2, 2]);
	});
});

function tilesPerColumn(container: Element) {
	const columns = container.querySelector('[data-testid="tile"]')?.parentElement
		?.parentElement?.parentElement;

	return [...(columns?.children ?? [])].map((column) => column.children.length);
}

function nextFrame() {
	return new Promise((resolve) => requestAnimationFrame(resolve));
}
