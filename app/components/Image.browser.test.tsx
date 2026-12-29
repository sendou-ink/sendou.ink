import type { JSX } from "@solidjs/web";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import { Avatar } from "./Avatar";
import { Image } from "./Image";

/** Ends in a fragment, which takes the extension `Image` appends. */
const LOADING_PATH = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>')}#`;

describe("lazy loading", () => {
	test.each([
		{
			name: "Image",
			component: () => (
				<Image path="/test" alt="Test" crossOrigin="anonymous" />
			),
			before: ["loading", "crossorigin"],
		},
		{
			name: "Avatar",
			component: () => <Avatar size="sm" alt="Test" />,
			before: ["loading"],
		},
	])("$name gets its source after $before", async ({ component, before }) => {
		const screen = await render(component);

		const attributes = screen
			.getByAltText("Test")
			.element()
			.getAttributeNames();

		expect(attributes).toEqual(expect.arrayContaining([...before, "src"]));
		for (const name of before) {
			expect(attributes.indexOf(name)).toBeLessThan(attributes.indexOf("src"));
		}
	});
});

describe("width in a row too narrow for it", () => {
	const drawnWidth = async (component: () => JSX.Element) => {
		const screen = await render(() => (
			<div style={{ display: "flex", width: "100px" }}>
				{component()}
				<span>Unbreakablelongname</span>
			</div>
		));

		return screen.getByAltText("Test").element().getBoundingClientRect().width;
	};

	test("Image keeps an icon at its full width", async () => {
		expect(
			await drawnWidth(() => <Image path="/test" alt="Test" size={20} />),
		).toBe(20);
	});

	test("a plain img in a wrapper keeps the width it states", async () => {
		expect(
			await drawnWidth(() => (
				<div>
					<img src="/test.avif" alt="Test" width={20} height={20} />
				</div>
			)),
		).toBe(20);
	});
});

describe("width in a container narrower than it", () => {
	test.each([
		{ why: "the widest icon keeps its width", width: 64, drawn: 64 },
		{ why: "the narrowest picture scales down", width: 65, drawn: 50 },
		{ why: "a large picture scales down", width: 320, drawn: 50 },
	])("$why", async ({ width, drawn }) => {
		const screen = await render(() => (
			<div style={{ width: "50px" }}>
				<Image path={LOADING_PATH} alt="Test" width={width} height={40} />
			</div>
		));

		const image = screen.getByAltText("Test").element() as HTMLImageElement;
		await expect.poll(() => image.naturalWidth).toBeGreaterThan(0);

		expect(image.getBoundingClientRect().width).toBe(drawn);
	});
});
