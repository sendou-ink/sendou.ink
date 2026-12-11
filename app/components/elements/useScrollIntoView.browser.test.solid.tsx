// twin-of: useScrollIntoView.browser.test.tsx@efbc8fa27a4b
import { afterEach, describe, expect, test } from "vitest";
import { lockScroll } from "~/modules/scroll-lock/scroll-lock";
import { invariant } from "~/utils/invariant";
import { render } from "~/utils/test-render.solid";
import { closeKeyboard, KEYBOARD_HEIGHT, openKeyboard } from "./tests/keyboard";
import { useScrollIntoView } from "./useScrollIntoView";

const PAGE_HEIGHT = 5000;
const ANCHOR_HEIGHT = 40;

afterEach(() => {
	closeKeyboard();
	window.scrollTo(0, 0);
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

function Anchored(props: { top: number }) {
	let anchor: HTMLDivElement | undefined;
	useScrollIntoView(
		() => true,
		() => anchor ?? null,
	);

	return (
		<>
			<div style={{ height: `${PAGE_HEIGHT}px` }} />
			<div
				ref={anchor}
				data-testid="anchor"
				style={{
					position: "absolute",
					top: `${props.top}px`,
					left: "0px",
					width: "100px",
					height: `${ANCHOR_HEIGHT}px`,
				}}
			/>
		</>
	);
}

function anchorRect() {
	const anchor = document.querySelector('[data-testid="anchor"]');
	invariant(anchor);
	return anchor.getBoundingClientRect();
}

function visualViewportHeight() {
	const viewport = window.visualViewport;
	invariant(viewport);
	return viewport.height;
}

describe("useScrollIntoView", () => {
	test("scrolls the page so the anchor sits above the keyboard opening over it", async () => {
		const top = visualViewportHeight() - KEYBOARD_HEIGHT + 20;
		await render(() => <Anchored top={top} />);

		openKeyboard();

		await expect
			.poll(() => anchorRect().bottom)
			.toBeLessThanOrEqual(visualViewportHeight());
		expect(window.scrollY).toBeGreaterThan(0);
	});

	test("leaves the page alone when the anchor is above the keyboard already", async () => {
		await render(() => <Anchored top={100} />);

		openKeyboard();
		await settle();

		expect(window.scrollY).toBe(0);
	});

	test("leaves the page alone when the viewport did not shrink to a keyboard", async () => {
		const top = visualViewportHeight() - KEYBOARD_HEIGHT + 20;
		await render(() => <Anchored top={top} />);

		window.visualViewport?.dispatchEvent(new Event("resize"));
		await settle();

		expect(window.scrollY).toBe(0);
	});

	test("does not scroll a scroll locked page", async () => {
		const top = visualViewportHeight() - KEYBOARD_HEIGHT + 20;
		await render(() => <Anchored top={top} />);
		const release = lockScroll();

		try {
			openKeyboard();
			await settle();

			expect(window.scrollY).toBe(0);
		} finally {
			release();
		}
	});
});
