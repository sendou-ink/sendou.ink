import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import { Avatar } from "./Avatar";
import { Image } from "./Image";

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
