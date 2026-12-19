import { afterEach, describe, expect, test, vi } from "vitest";
import { isScrollLocked, lockScroll } from "./scroll-lock";

let cleanupFns: Array<() => void> = [];

afterEach(async () => {
	for (const cleanup of cleanupFns) {
		cleanup();
	}
	cleanupFns = [];
	await vi.waitFor(() => expect(isScrollLocked()).toBe(false));
});

/** The release lands a moment after the last lock goes, this outwaits it. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

/** Content spanning the page, which must not move when the scrollbar goes. */
function makePageScroll() {
	const content = document.createElement("div");
	content.style.height = "300vh";
	content.style.width = "100%";
	document.body.appendChild(content);
	cleanupFns.push(() => content.remove());
	return content;
}

describe("lockScroll", () => {
	test("hides the scrollbar without moving the content", async () => {
		const content = makePageScroll();
		const root = document.documentElement;
		const scrollbarWidth = window.innerWidth - root.clientWidth;
		const widthBefore = content.getBoundingClientRect().width;

		const release = lockScroll();
		cleanupFns.push(release);

		expect(document.body.style.overflow).toBe("hidden");
		expect(content.getBoundingClientRect().width).toBe(widthBefore);
		if (scrollbarWidth > 0) {
			expect(Number.parseFloat(document.body.style.paddingRight)).toBe(
				scrollbarWidth,
			);
			expect(root.style.getPropertyValue("--scrollbar-width")).toBe(
				`${scrollbarWidth}px`,
			);
		}

		release();
		await vi.waitFor(() => expect(document.body.style.overflow).toBe(""));
		expect(document.body.style.paddingRight).toBe("");
		expect(root.style.getPropertyValue("--scrollbar-width")).toBe("");
		expect(content.getBoundingClientRect().width).toBe(widthBefore);
	});

	test("keeps the page locked until every lock is released", async () => {
		const releaseFirst = lockScroll();
		const releaseSecond = lockScroll();
		cleanupFns.push(releaseFirst, releaseSecond);

		releaseFirst();
		await settle();
		expect(document.body.style.overflow).toBe("hidden");
		expect(isScrollLocked()).toBe(true);

		releaseSecond();
		await vi.waitFor(() => expect(document.body.style.overflow).toBe(""));
		expect(isScrollLocked()).toBe(false);
	});

	test("lets a lock taken right after the last release keep the styles in place", async () => {
		const releaseFirst = lockScroll();
		releaseFirst();
		const releaseSecond = lockScroll();
		cleanupFns.push(releaseSecond);

		await settle();

		expect(document.body.style.overflow).toBe("hidden");
		expect(isScrollLocked()).toBe(true);
	});

	test("puts back the inline styles it replaced", async () => {
		document.body.style.overflow = "scroll";
		cleanupFns.push(() => document.body.style.removeProperty("overflow"));

		const release = lockScroll();
		expect(document.body.style.overflow).toBe("hidden");

		release();
		await vi.waitFor(() => expect(document.body.style.overflow).toBe("scroll"));
	});

	test("releasing the same lock twice does not release another", async () => {
		const releaseFirst = lockScroll();
		const releaseSecond = lockScroll();
		cleanupFns.push(releaseSecond);

		releaseFirst();
		releaseFirst();
		await settle();

		expect(document.body.style.overflow).toBe("hidden");
	});

	test.each([
		{ why: "outside anything scrollable", scrolls: false, cancelled: true },
		{
			why: "in a scroll container that overflows",
			scrolls: true,
			cancelled: false,
		},
	])(
		"a touch drag that starts $why is cancelled: $cancelled",
		({ scrolls, cancelled }) => {
			const target = makeTouchTarget({ scrolls });

			const release = lockScroll();
			cleanupFns.push(release);

			expect(touchDrag(target)).toBe(cancelled);
		},
	);

	test("lets a pinch through", () => {
		const target = makeTouchTarget({ scrolls: false });

		const release = lockScroll();
		cleanupFns.push(release);

		expect(touchDrag(target, { fingers: 2 })).toBe(false);
	});

	test("leaves touch drags alone once released", async () => {
		const target = makeTouchTarget({ scrolls: false });

		const release = lockScroll();
		release();
		await vi.waitFor(() => expect(isScrollLocked()).toBe(false));

		expect(touchDrag(target)).toBe(false);
	});
});

/** A box inside a scroll container, whose content overflows it when `scrolls`. */
function makeTouchTarget({ scrolls }: { scrolls: boolean }) {
	const container = document.createElement("div");
	container.style.height = "100px";
	container.style.width = "100px";
	container.style.overflowY = "auto";
	const target = document.createElement("div");
	target.style.height = scrolls ? "300px" : "50px";
	container.appendChild(target);
	document.body.appendChild(container);
	cleanupFns.push(() => container.remove());
	return target;
}

/** Touches the target and moves the fingers, returns whether the move was cancelled. */
function touchDrag(target: Element, { fingers = 1 } = {}) {
	const touches = Array.from(
		{ length: fingers },
		(_, identifier) =>
			new Touch({
				identifier,
				target,
				clientX: 10 + identifier * 20,
				clientY: 10,
			}),
	);
	target.dispatchEvent(
		new TouchEvent("touchstart", { touches, bubbles: true, cancelable: true }),
	);
	const move = new TouchEvent("touchmove", {
		touches,
		bubbles: true,
		cancelable: true,
	});
	target.dispatchEvent(move);
	target.dispatchEvent(
		new TouchEvent("touchend", {
			touches: [],
			bubbles: true,
			cancelable: true,
		}),
	);

	return move.defaultPrevented;
}
