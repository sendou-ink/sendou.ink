import { flush } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import { Avatar } from "./Avatar";

const UNREACHABLE_URL = "https://localhost:1/avatar.webp";

describe("Avatar", () => {
	test("keeps its image when an error fires before the lazy image has loaded", async () => {
		const screen = await render(() => (
			<div style={{ "padding-top": "20000px" }}>
				<Avatar url={UNREACHABLE_URL} size="xs" alt="Test" />
			</div>
		));
		const img = screen.getByAltText("Test").element() as HTMLImageElement;
		expect(img.complete).toBe(false);

		img.dispatchEvent(new Event("error"));
		flush();

		expect(img.src).toContain("avatar");
	});

	test("falls back to an identicon when the image can't be loaded", async () => {
		const screen = await render(() => (
			<Avatar url={UNREACHABLE_URL} size="xs" alt="Test" />
		));

		await expect
			.element(screen.getByAltText("Test"))
			.toHaveAttribute("src", expect.stringMatching(/^data:/));
	});
});
