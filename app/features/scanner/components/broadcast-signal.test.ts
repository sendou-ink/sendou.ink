import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { BroadcastGameSignal } from "~/features/broadcast/broadcast-types";
import { postGameSignal } from "./broadcast-signal";

const SEEN_AT = 1_790_000_000_000;
const URL = "/to/1/broadcast/sendou/game";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
	vi.useFakeTimers({ now: SEEN_AT + 500 });
	vi.stubGlobal("fetch", fetchMock);
	fetchMock.mockReset();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const post = (isTargetKept = () => true) =>
	postGameSignal({
		url: URL,
		event: { type: "start", inks: null },
		gameId: SEEN_AT,
		seenAt: SEEN_AT,
		isTargetKept,
	});

const sentSignals = () =>
	fetchMock.mock.calls.map(
		([, init]) => JSON.parse(init?.body as string) as BroadcastGameSignal,
	);

const ok = () => new Response(null, { status: 204 });

describe("postGameSignal", () => {
	test("sends the game the signal is of and how long ago it was seen", async () => {
		fetchMock.mockResolvedValueOnce(ok());

		expect(await post()).toBeNull();
		expect(sentSignals()).toEqual([
			{ type: "start", inks: null, gameId: SEEN_AT, ageMs: 500 },
		]);
	});

	test("retries a signal that didn't go through, saying how late it is", async () => {
		fetchMock
			.mockRejectedValueOnce(new TypeError("Failed to fetch"))
			.mockResolvedValueOnce(new Response(null, { status: 502 }))
			.mockResolvedValueOnce(ok());

		const result = post();
		await vi.runAllTimersAsync();

		expect(await result).toBeNull();
		expect(sentSignals().map((signal) => signal.ageMs)).toEqual([
			500, 1_500, 2_500,
		]);
	});

	test("gives up on a signal after ten seconds of retrying", async () => {
		fetchMock.mockImplementation(
			async () => new Response(null, { status: 503 }),
		);

		const result = post();
		await vi.runAllTimersAsync();

		expect(await result).toBe("HTTP 503");
		expect(fetchMock).toHaveBeenCalledTimes(10);
	});

	test("doesn't retry a signal the broadcast refused", async () => {
		fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));

		expect(await post()).toBe("HTTP 403");
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	test("stops retrying once the capture follows another broadcast", async () => {
		fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

		const result = post(() => false);
		await vi.runAllTimersAsync();

		expect(await result).toBe("Failed to fetch");
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	test("gives up on an attempt left without an answer", async () => {
		// its native timer isn't one the fake timers run
		vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
			const controller = new AbortController();
			setTimeout(
				() => controller.abort(new DOMException("timed out", "TimeoutError")),
				ms,
			);
			return controller.signal;
		});
		fetchMock.mockImplementationOnce(
			(_url, init) =>
				new Promise((_resolve, reject) =>
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					),
				),
		);
		fetchMock.mockResolvedValueOnce(ok());

		const result = post();
		await vi.runAllTimersAsync();

		expect(await result).toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
