import type * as React from "react";
import { createMemoryRouter, RouterProvider, useFetcher } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import type { ServerEvent } from "~/features/events/events-types";
import { getSessionId } from "~/utils/session-id";
import {
	useHoldRevalidationsDuringSubmissions,
	useLiveRevalidation,
	useServerRevalidationEvents,
} from "./chat-hooks";

const mocks = vi.hoisted(() => ({
	holdRevalidations: vi.fn(),
	releaseHold: vi.fn(),
	revalidateWithScope: vi.fn(),
	scheduleBroadcastRevalidation: vi.fn(),
	user: undefined as { id: number } | undefined,
	catchUpOptions: null as {
		enabled: boolean;
		onCatchUp: () => void;
	} | null,
	serverEventListener: null as ((event: unknown) => void) | null,
}));

vi.mock("~/features/auth/core/user", () => ({
	useUser: () => mocks.user,
}));

vi.mock("./revalidation-scope", () => ({
	holdRevalidations: mocks.holdRevalidations,
	revalidateWithScope: mocks.revalidateWithScope,
	scheduleBroadcastRevalidation: mocks.scheduleBroadcastRevalidation,
}));

vi.mock("~/features/events/events-hooks", () => ({
	useEventsTopic: () => {},
	useEventStreamCatchUp: (options: {
		enabled: boolean;
		onCatchUp: () => void;
	}) => {
		mocks.catchUpOptions = options;
		return () => {};
	},
	useServerEventListener: (listener: (event: unknown) => void) => {
		mocks.serverEventListener = listener;
	},
}));

const renderWithRouter = (element: React.ReactElement) =>
	render(
		<RouterProvider router={createMemoryRouter([{ path: "/", element }])} />,
	);

afterEach(() => {
	mocks.holdRevalidations.mockReset();
	mocks.releaseHold.mockClear();
	mocks.revalidateWithScope.mockClear();
	mocks.scheduleBroadcastRevalidation.mockClear();
	mocks.user = undefined;
	mocks.catchUpOptions = null;
	mocks.serverEventListener = null;
});

function LiveRevalidator({ enabled }: { enabled: boolean }) {
	useLiveRevalidation(enabled);

	return null;
}

describe("useLiveRevalidation", () => {
	test.each([
		{ why: "logged in and enabled", user: { id: 1 }, enabled: true, on: true },
		{ why: "logged out visitor", user: undefined, enabled: true, on: false },
		{ why: "explicitly disabled", user: { id: 1 }, enabled: false, on: false },
	])("catching up is $on for a $why", async ({ user, enabled, on }) => {
		mocks.user = user;

		await renderWithRouter(<LiveRevalidator enabled={enabled} />);

		expect(mocks.catchUpOptions?.enabled).toBe(on);
	});

	test("a catch-up revalidates unscoped, without the broadcast jitter on top", async () => {
		mocks.user = { id: 1 };

		await renderWithRouter(<LiveRevalidator enabled />);
		mocks.catchUpOptions?.onCatchUp();

		expect(mocks.revalidateWithScope).toHaveBeenCalledWith(
			expect.any(Function),
			undefined,
		);
		expect(mocks.scheduleBroadcastRevalidation).not.toHaveBeenCalled();
	});
});

function RevalidationEvents() {
	useServerRevalidationEvents(1);

	return null;
}

const emitServerEvent = (event: ServerEvent) => {
	mocks.serverEventListener?.(event);
};

describe("useServerRevalidationEvents", () => {
	test("schedules a revalidation for another actor's broadcast", async () => {
		await renderWithRouter(<RevalidationEvents />);

		emitServerEvent({
			kind: "revalidate",
			scope: "MATCH_RESULTS",
			authorUserId: 2,
		});

		expect(mocks.scheduleBroadcastRevalidation).toHaveBeenCalledWith(
			expect.any(Function),
			"MATCH_RESULTS",
		);
	});

	test("skips a broadcast this tab's own submission caused", async () => {
		await renderWithRouter(<RevalidationEvents />);

		emitServerEvent({
			kind: "revalidate",
			authorUserId: 1,
			authorSessionId: getSessionId(),
		});

		expect(mocks.scheduleBroadcastRevalidation).not.toHaveBeenCalled();
	});

	test("schedules a revalidation for the current user's action in another tab", async () => {
		await renderWithRouter(<RevalidationEvents />);

		emitServerEvent({
			kind: "revalidate",
			authorUserId: 1,
			authorSessionId: "other-tab",
		});

		expect(mocks.scheduleBroadcastRevalidation).toHaveBeenCalled();
	});

	test("ignores events of other kinds", async () => {
		await renderWithRouter(<RevalidationEvents />);

		emitServerEvent({ kind: "notificationsChanged" });

		expect(mocks.scheduleBroadcastRevalidation).not.toHaveBeenCalled();
	});
});

function SubmittingFetcher({ method }: { method: "get" | "post" }) {
	useHoldRevalidationsDuringSubmissions();
	const fetcher = useFetcher();

	return (
		<fetcher.Form method={method} action="/action">
			<button type="submit">Submit</button>
		</fetcher.Form>
	);
}

describe("useHoldRevalidationsDuringSubmissions", () => {
	test("holds revalidations while a fetcher submission is in flight", async () => {
		mocks.holdRevalidations.mockReturnValue(mocks.releaseHold);
		let resolveAction!: () => void;
		const router = createMemoryRouter([
			{ path: "/", element: <SubmittingFetcher method="post" /> },
			{
				path: "/action",
				action: () =>
					new Promise<null>((resolve) => {
						resolveAction = () => resolve(null);
					}),
			},
		]);

		const screen = await render(<RouterProvider router={router} />);
		await screen.getByRole("button", { name: "Submit" }).click();

		await vi.waitFor(() => expect(mocks.holdRevalidations).toHaveBeenCalled());
		expect(mocks.releaseHold).not.toHaveBeenCalled();

		resolveAction();
		await vi.waitFor(() => expect(mocks.releaseHold).toHaveBeenCalledTimes(1));
	});

	test("does not hold for a GET submission", async () => {
		const router = createMemoryRouter([
			{ path: "/", element: <SubmittingFetcher method="get" /> },
			{ path: "/action", loader: () => new Promise<null>(() => {}) },
		]);

		const screen = await render(<RouterProvider router={router} />);
		await screen.getByRole("button", { name: "Submit" }).click();

		await vi.waitFor(() =>
			expect(router.state.fetchers.values().next().value?.state).toBe(
				"loading",
			),
		);
		expect(mocks.holdRevalidations).not.toHaveBeenCalled();
	});
});
