import { afterEach, describe, expect, test, vi } from "vitest";
import type { ServerEvent } from "~/features/events/events-types";
import { useMutation } from "~/hooks/useMutation";
import { getSessionId } from "~/utils/session-id";
import { render } from "~/utils/test-render";
import {
	useHoldRevalidationsDuringSubmissions,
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

afterEach(() => {
	mocks.holdRevalidations.mockReset();
	mocks.releaseHold.mockClear();
	mocks.revalidateWithScope.mockClear();
	mocks.scheduleBroadcastRevalidation.mockClear();
	mocks.catchUpOptions = null;
	mocks.serverEventListener = null;
	vi.restoreAllMocks();
});

function RevalidationEvents() {
	useServerRevalidationEvents(() => 1);

	return null;
}

const emitServerEvent = (event: ServerEvent) => {
	mocks.serverEventListener?.(event);
};

describe("useServerRevalidationEvents", () => {
	test("a catch-up revalidates unscoped, without the broadcast jitter on top", async () => {
		await render(() => <RevalidationEvents />);
		mocks.catchUpOptions?.onCatchUp();

		expect(mocks.revalidateWithScope).toHaveBeenCalledExactlyOnceWith(
			expect.any(Function),
			undefined,
		);
		expect(mocks.scheduleBroadcastRevalidation).not.toHaveBeenCalled();
	});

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

describe("useHoldRevalidationsDuringSubmissions", () => {
	test("holds revalidations while a mutation is in flight", async () => {
		mocks.holdRevalidations.mockReturnValue(mocks.releaseHold);
		const answer = Promise.withResolvers<void>();
		function Submitter() {
			useHoldRevalidationsDuringSubmissions();
			const submit = useMutation(() => answer.promise);

			return (
				<button type="button" onClick={() => submit()}>
					Submit
				</button>
			);
		}

		const screen = await render(() => <Submitter />);
		await screen.getByRole("button", { name: "Submit" }).click();

		await vi.waitFor(() => expect(mocks.holdRevalidations).toHaveBeenCalled());
		expect(mocks.releaseHold).not.toHaveBeenCalled();

		answer.resolve();
		await vi.waitFor(() => expect(mocks.releaseHold).toHaveBeenCalledTimes(1));
	});
});
