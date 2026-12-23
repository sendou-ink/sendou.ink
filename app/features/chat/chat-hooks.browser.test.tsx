import { afterEach, describe, expect, test, vi } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import type { ServerEvent } from "~/features/events/events-types";
import { useFetcher } from "~/glue/fetcher";
import { getSessionId } from "~/utils/session-id";
import { render } from "~/utils/test-render";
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
	catchUpOptions: null as {
		enabled: () => boolean;
		onCatchUp: () => void;
	} | null,
	serverEventListener: null as ((event: unknown) => void) | null,
}));

vi.mock("./revalidation-scope", async (importOriginal) => ({
	...(await importOriginal<typeof import("./revalidation-scope")>()),
	holdRevalidations: mocks.holdRevalidations,
	revalidateWithScope: mocks.revalidateWithScope,
	scheduleBroadcastRevalidation: mocks.scheduleBroadcastRevalidation,
}));

vi.mock("~/features/events/events-hooks", () => ({
	useEventsTopic: () => {},
	useEventStreamCatchUp: (options: {
		enabled: () => boolean;
		onCatchUp: () => void;
	}) => {
		mocks.catchUpOptions = options;
		return () => {};
	},
	useServerEventListener: (listener: (event: unknown) => void) => {
		mocks.serverEventListener = listener;
	},
}));

const asUser = (user: { id: number } | undefined) =>
	user as LoggedInUser | undefined;

afterEach(() => {
	mocks.holdRevalidations.mockReset();
	mocks.releaseHold.mockClear();
	mocks.revalidateWithScope.mockClear();
	mocks.scheduleBroadcastRevalidation.mockClear();
	mocks.catchUpOptions = null;
	mocks.serverEventListener = null;
	vi.restoreAllMocks();
});

function LiveRevalidator(props: { enabled: boolean }) {
	useLiveRevalidation(() => props.enabled);

	return null;
}

describe("useLiveRevalidation", () => {
	test.each([
		{ why: "logged in and enabled", user: { id: 1 }, enabled: true, on: true },
		{ why: "logged out visitor", user: undefined, enabled: true, on: false },
		{ why: "explicitly disabled", user: { id: 1 }, enabled: false, on: false },
	])("catching up is $on for a $why", async ({ user, enabled, on }) => {
		await render(() => <LiveRevalidator enabled={enabled} />, {
			user: asUser(user),
		});

		expect(mocks.catchUpOptions?.enabled()).toBe(on);
	});

	test("a catch-up revalidates unscoped, without the broadcast jitter on top", async () => {
		await render(() => <LiveRevalidator enabled />, {
			user: asUser({ id: 1 }),
		});
		mocks.catchUpOptions?.onCatchUp();

		expect(mocks.revalidateWithScope).toHaveBeenCalledWith(
			expect.any(Function),
			undefined,
		);
		expect(mocks.scheduleBroadcastRevalidation).not.toHaveBeenCalled();
	});
});

function RevalidationEvents() {
	useServerRevalidationEvents(() => 1);

	return null;
}

const emitServerEvent = (event: ServerEvent) => {
	mocks.serverEventListener?.(event);
};

describe("useServerRevalidationEvents", () => {
	test("schedules a revalidation for another actor's broadcast", async () => {
		await render(() => <RevalidationEvents />);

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
		await render(() => <RevalidationEvents />);

		emitServerEvent({
			kind: "revalidate",
			authorUserId: 1,
			authorSessionId: getSessionId(),
		});

		expect(mocks.scheduleBroadcastRevalidation).not.toHaveBeenCalled();
	});

	test("schedules a revalidation for the current user's action in another tab", async () => {
		await render(() => <RevalidationEvents />);

		emitServerEvent({
			kind: "revalidate",
			authorUserId: 1,
			authorSessionId: "other-tab",
		});

		expect(mocks.scheduleBroadcastRevalidation).toHaveBeenCalled();
	});

	test("ignores events of other kinds", async () => {
		await render(() => <RevalidationEvents />);

		emitServerEvent({ kind: "notificationsChanged" });

		expect(mocks.scheduleBroadcastRevalidation).not.toHaveBeenCalled();
	});
});

function SubmittingFetcher(props: { method: "get" | "post" }) {
	useHoldRevalidationsDuringSubmissions();
	const fetcher = useFetcher();

	return (
		<form
			method={props.method}
			action="/action"
			onSubmit={(event) => {
				event.preventDefault();
				void fetcher.submit(event.currentTarget, {
					method: props.method,
					action: "/action",
				});
			}}
		>
			<button type="submit">Submit</button>
			<output data-testid="fetcher-state">{fetcher.state()}</output>
		</form>
	);
}

/** Answers the fetcher's request to `/action` once `respond` is called, never when it isn't. */
function mockActionRoute() {
	let respond!: () => void;
	vi.spyOn(window, "fetch").mockImplementation(
		() =>
			new Promise<Response>((resolve) => {
				respond = () => resolve(new Response(null));
			}),
	);

	return { respond: () => respond() };
}

describe("useHoldRevalidationsDuringSubmissions", () => {
	test("holds revalidations while a fetcher submission is in flight", async () => {
		mocks.holdRevalidations.mockReturnValue(mocks.releaseHold);
		const action = mockActionRoute();

		const screen = await render(() => <SubmittingFetcher method="post" />);
		await screen.getByRole("button", { name: "Submit" }).click();

		await vi.waitFor(() => expect(mocks.holdRevalidations).toHaveBeenCalled());
		expect(mocks.releaseHold).not.toHaveBeenCalled();

		action.respond();
		await vi.waitFor(() => expect(mocks.releaseHold).toHaveBeenCalledTimes(1));
	});

	test("does not hold for a GET submission", async () => {
		mockActionRoute();

		const screen = await render(() => <SubmittingFetcher method="get" />);
		await screen.getByRole("button", { name: "Submit" }).click();

		await expect
			.element(screen.getByTestId("fetcher-state"))
			.toHaveTextContent("loading");
		expect(mocks.holdRevalidations).not.toHaveBeenCalled();
	});
});
