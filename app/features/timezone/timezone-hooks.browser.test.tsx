import { beforeEach, describe, expect, test, vi } from "vitest";
import { localTimeZone } from "~/utils/dates";
import { render } from "~/utils/test-render";

const mocks = vi.hoisted(() => ({
	hydrationEndCallbacks: [] as Array<() => void>,
	revalidate: vi.fn(),
}));

vi.mock("solid-js", async (importOriginal) => ({
	...(await importOriginal<typeof import("solid-js")>()),
	onHydrationEnd: (callback: () => void) => {
		mocks.hydrationEndCallbacks.push(callback);
	},
}));

vi.mock("@solidjs/router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@solidjs/router")>()),
	revalidate: mocks.revalidate,
}));

async function renderHook(args: {
	isLoggedIn: boolean;
	serverTimezone: string | null;
}) {
	// once per page load, so every test needs a module of its own
	vi.resetModules();
	const { useRevalidateOnStaleTimezone } = await import("./timezone-hooks");

	function Page() {
		useRevalidateOnStaleTimezone({
			isLoggedIn: () => args.isLoggedIn,
			serverTimezone: () => args.serverTimezone,
		});

		return <div />;
	}

	await render(() => <Page />);
}

describe("useRevalidateOnStaleTimezone", () => {
	beforeEach(() => {
		mocks.hydrationEndCallbacks = [];
		mocks.revalidate.mockClear();
	});

	test("loads the data again only once hydration has ended", async () => {
		await renderHook({ isLoggedIn: true, serverTimezone: null });

		await expect.poll(() => mocks.hydrationEndCallbacks).toHaveLength(1);
		expect(mocks.revalidate).not.toHaveBeenCalled();

		mocks.hydrationEndCallbacks[0]();

		await expect.poll(() => mocks.revalidate.mock.calls).toHaveLength(1);
	});

	test.each([
		{
			why: "the server rendered in the browser's timezone",
			args: { isLoggedIn: true, serverTimezone: localTimeZone() },
		},
		{
			why: "the viewer is logged out",
			args: { isLoggedIn: false, serverTimezone: null },
		},
	])("keeps the data when $why", async ({ args }) => {
		await renderHook(args);

		expect(mocks.hydrationEndCallbacks).toHaveLength(0);
		expect(mocks.revalidate).not.toHaveBeenCalled();
	});
});
