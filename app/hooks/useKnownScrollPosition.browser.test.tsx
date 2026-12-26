import { createRouter } from "@solidjs/router";
import { render } from "@solidjs/web";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { useKnownScrollPosition } from "./useKnownScrollPosition";

const testPageUrl = window.location.href;

afterEach(() => {
	window.history.replaceState(null, "", testPageUrl);
});

test("going back to a page that was never scrolled shows its top", async () => {
	const Router = createRouter({
		routes: [
			{
				path: "/unscrolled",
				component: () => (
					<div style={{ height: "5000px" }}>
						<a href="/scrolled">Next</a>
					</div>
				),
			},
			{
				path: "/scrolled",
				component: () => <div style={{ height: "5000px" }}>Scrolled</div>,
			},
		],
	});
	window.history.replaceState(null, "", "/unscrolled");
	const container = document.body.appendChild(document.createElement("div"));
	const dispose = render(
		() => (
			<Router>
				{(props) => {
					useKnownScrollPosition();

					return <>{props.children}</>;
				}}
			</Router>
		),
		container,
	);

	try {
		await page.getByRole("link", { name: "Next" }).click();
		await expect.element(page.getByText("Scrolled")).toBeInTheDocument();
		window.scrollTo(0, 1000);
		await vi.waitFor(() => expect(window.scrollY).toBe(1000));
		await nextFrames();

		window.history.back();
		await expect
			.element(page.getByRole("link", { name: "Next" }))
			.toBeInTheDocument();
		await vi.waitFor(() => expect(window.scrollY).toBe(0));
	} finally {
		dispose();
		container.remove();
	}
});

function nextFrames() {
	return new Promise((resolve) =>
		requestAnimationFrame(() => requestAnimationFrame(resolve)),
	);
}
