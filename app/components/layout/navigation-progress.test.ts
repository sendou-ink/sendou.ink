import NProgress from "nprogress";
import { afterEach, describe, expect, test, vi } from "vitest";
import * as NavigationProgress from "./navigation-progress";

vi.mock("nprogress", () => ({ default: { start: vi.fn(), done: vi.fn() } }));

afterEach(() => {
	NavigationProgress.setLoading(false);
	vi.clearAllMocks();
});

describe("NavigationProgress.setLoading", () => {
	test("shows the bar while a navigation loads", () => {
		NavigationProgress.setLoading(true);

		expect(NProgress.start).toHaveBeenCalledOnce();
	});

	test("leaves a claimed navigation to the component that claimed it", () => {
		NavigationProgress.claim();
		NavigationProgress.setLoading(true);

		expect(NProgress.start).not.toHaveBeenCalled();
	});

	test("shows the bar again for the navigation after a claimed one", () => {
		NavigationProgress.claim();
		NavigationProgress.setLoading(true);
		NavigationProgress.setLoading(false);
		NavigationProgress.setLoading(true);

		expect(NProgress.start).toHaveBeenCalledOnce();
	});
});

describe("NavigationProgress.release", () => {
	test("hands a claimed navigation still loading back to the bar", () => {
		NavigationProgress.claim();
		NavigationProgress.setLoading(true);
		NavigationProgress.release();

		expect(NProgress.start).toHaveBeenCalledOnce();
	});

	test("does nothing when no navigation is claimed", () => {
		NavigationProgress.setLoading(true);
		vi.clearAllMocks();
		NavigationProgress.release();

		expect(NProgress.start).not.toHaveBeenCalled();
	});
});
