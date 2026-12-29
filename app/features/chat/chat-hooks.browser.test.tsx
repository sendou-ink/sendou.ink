import { query, type RouteSectionProps, revalidate } from "@solidjs/router";
import { createMemo, createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ServerEvent } from "~/features/events/events-types";
import { useMutation } from "~/hooks/useMutation";
import { getSessionId } from "~/utils/session-id";
import { render, renderRoutes } from "~/utils/test-render";
import {
	createLiveData,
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

const server = {
	score: 0,
	answered: Promise.resolve(),
};

const matchDetails = query(async (matchId: string) => {
	const score = server.score;
	await server.answered;

	return { matchId, score };
}, "matchDetails");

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
			spreadMs: 40,
			scope: "MATCH_RESULTS",
			authorUserId: 2,
		});

		expect(mocks.scheduleBroadcastRevalidation).toHaveBeenCalledWith(
			expect.any(Function),
			expect.objectContaining({ scope: "MATCH_RESULTS", spreadMs: 40 }),
		);
	});

	test("skips a broadcast this tab's own submission caused", async () => {
		await render(() => <RevalidationEvents />);

		emitServerEvent({
			kind: "revalidate",
			spreadMs: 40,
			authorUserId: 1,
			authorSessionId: getSessionId(),
		});

		expect(mocks.scheduleBroadcastRevalidation).not.toHaveBeenCalled();
	});

	test("schedules a revalidation for the current user's action in another tab", async () => {
		await render(() => <RevalidationEvents />);

		emitServerEvent({
			kind: "revalidate",
			spreadMs: 40,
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

describe("createLiveData", () => {
	beforeEach(() => {
		query.clear();
		server.score = 0;
		server.answered = Promise.resolve();
	});

	test("a click changing what is shown of the data works while it is refetched", async () => {
		const screen = await renderMatchPage();
		await expect.element(screen.getByText("Match 1: 0")).toBeVisible();
		const resolveAnswers = delayAnswers();
		server.score = 1;
		revalidate(matchDetails.key);

		await screen.getByRole("button", { name: "Detailed" }).click();

		await expect.element(screen.getByText("Detailed match 1: 0")).toBeVisible();

		resolveAnswers();

		await expect.element(screen.getByText("Detailed match 1: 1")).toBeVisible();
	});

	test("a navigation to other data waits for it", async () => {
		const screen = await renderMatchPage();
		await expect.element(screen.getByText("Match 1: 0")).toBeVisible();
		const resolveAnswers = delayAnswers();

		await screen.getByRole("link", { name: "Next match" }).click();
		await nextFrames();

		await expect.element(screen.getByText("Match 1: 0")).toBeVisible();
		await expect.element(screen.getByText("Page of match 1")).toBeVisible();

		resolveAnswers();

		await expect.element(screen.getByText("Match 2: 0")).toBeVisible();
		await expect.element(screen.getByText("Page of match 2")).toBeVisible();
	});

	test("the data in a mutation's answer shows in the frame its pending state ends", async () => {
		const screen = await renderMatchPage();
		await expect.element(screen.getByText("Match 1: 0")).toBeVisible();
		const button = screen.getByRole("button", { name: "Report" }).element();
		const framesShown = new Set<string>();
		const recordFrame = () => {
			framesShown.add(
				`${screen.getByTestId("match").element().textContent}, ${button.textContent}`,
			);
			frame = requestAnimationFrame(recordFrame);
		};
		let frame = requestAnimationFrame(recordFrame);

		await screen.getByRole("button", { name: "Report" }).click();
		await expect.element(screen.getByText("Match 1: 1")).toBeVisible();
		await nextFrames();
		cancelAnimationFrame(frame);

		expect([...framesShown]).toEqual([
			"Match 1: 0, Report",
			"Match 1: 0, Reporting",
			"Match 1: 1, Report",
		]);
	});
});

function delayAnswers() {
	const { promise, resolve } = Promise.withResolvers<void>();
	server.answered = promise;

	return resolve;
}

async function nextFrames() {
	for (let i = 0; i < 3; i++) {
		await new Promise(requestAnimationFrame);
	}
}

function renderMatchPage() {
	return renderRoutes(
		[
			{
				path: "/:id",
				component: (props: RouteSectionProps) => (
					<MatchPage id={props.params.id as string} />
				),
			},
		],
		{
			path: "/1",
		},
	);
}

function MatchPage(props: { id: string }) {
	const match = createLiveData(matchDetails, () => [props.id]);
	const [isDetailed, setIsDetailed] = createSignal(false);
	const text = createMemo(
		() =>
			`${isDetailed() ? "Detailed match" : "Match"} ${match().matchId}: ${match().score}`,
	);
	const report = useMutation(async () => {
		await nextFrames();
		// what the router does with the data in an answer
		query.set(matchDetails.keyFor("1"), { matchId: "1", score: 1 } as never);
		revalidate(matchDetails.key, false);
	});

	return (
		<>
			<div data-testid="match">{text()}</div>
			<div>Page of match {props.id}</div>
			<a href="/2">Next match</a>
			<button type="button" onClick={() => setIsDetailed(true)}>
				Detailed
			</button>
			<button type="button" onClick={() => void report()}>
				{report.pending() ? "Reporting" : "Report"}
			</button>
		</>
	);
}
