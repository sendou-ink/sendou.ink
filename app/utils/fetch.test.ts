import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fetchMutation, fetchWithTimeout } from "./fetch";
import { logger } from "./logger";

const fetchMock = vi.fn(
	(_input: RequestInfo | URL, init?: RequestInit) =>
		new Promise<Response>((resolve, reject) => {
			init?.signal?.addEventListener("abort", () =>
				reject(init.signal?.reason),
			);
			setTimeout(() => resolve(new Response("ok")), 1000);
		}),
);

describe("fetchWithTimeout", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal("fetch", fetchMock);
		vi.spyOn(logger, "error").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	test("aborts with a TimeoutError once the timeout elapses", async () => {
		const promise = fetchWithTimeout("https://example.com", undefined, 100);
		await vi.advanceTimersByTimeAsync(100);

		await expect(promise).rejects.toMatchObject({ name: "TimeoutError" });
		expect(logger.error).toHaveBeenCalledWith("Fetch timed out");
	});

	test("still times out when the caller passes their own signal", async () => {
		const promise = fetchWithTimeout(
			"https://example.com",
			{ signal: new AbortController().signal },
			100,
		);
		await vi.advanceTimersByTimeAsync(100);

		await expect(promise).rejects.toMatchObject({ name: "TimeoutError" });
	});

	test("caller abort rejects without logging a timeout", async () => {
		const controller = new AbortController();
		const promise = fetchWithTimeout(
			"https://example.com",
			{ signal: controller.signal },
			100,
		);
		controller.abort();

		await expect(promise).rejects.toMatchObject({ name: "AbortError" });
		await vi.advanceTimersByTimeAsync(200);
		expect(logger.error).not.toHaveBeenCalled();
	});

	test("failed fetch does not log a timeout later", async () => {
		fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
		const promise = fetchWithTimeout("https://example.com", undefined, 100);

		await expect(promise).rejects.toThrow("fetch failed");
		await vi.advanceTimersByTimeAsync(200);
		expect(logger.error).not.toHaveBeenCalled();
	});

	test("resolves with the response when it arrives in time", async () => {
		const promise = fetchWithTimeout("https://example.com", undefined, 5000);
		await vi.advanceTimersByTimeAsync(1000);

		await expect(promise).resolves.toBeInstanceOf(Response);
		expect(logger.error).not.toHaveBeenCalled();
	});
});

describe("fetchMutation", () => {
	const currentUrl = new URL("https://sendou.ink/lfg/new?type=PLAYER");
	const actionRequest = () =>
		new Request("https://sendou.ink/lfg/new.data", { method: "POST" });
	const failingFetch = async (): Promise<Response> => {
		throw new TypeError("Failed to fetch");
	};

	const expectErrorToastRedirect = (response: Response) => {
		expect(response.status).toBe(204);
		expect(response.headers.get("X-Remix-Redirect")).toMatch(
			/^\/lfg\/new\?type=PLAYER&__error=.+/,
		);
	};

	test.each([
		{ why: "proxy 502", status: 502 },
		{ why: "proxy 504", status: 504 },
		{ why: "plain 500", status: 500 },
	])(
		"turns a $why without the app's header into an error toast redirect",
		async ({ status }) => {
			const response = await fetchMutation(
				async () => new Response("<html>Bad gateway</html>", { status }),
				actionRequest(),
				undefined,
				currentUrl,
			);

			expectErrorToastRedirect(response);
		},
	);

	test("turns a dropped connection into an error toast redirect", async () => {
		const response = await fetchMutation(
			failingFetch,
			actionRequest(),
			undefined,
			currentUrl,
		);

		expectErrorToastRedirect(response);
	});

	test.each<{ why: string; status: number; headers: HeadersInit }>([
		{
			why: "the app's own 500",
			status: 500,
			headers: { "X-Remix-Response": "yes" },
		},
		{ why: "a 4xx", status: 400, headers: {} },
		{ why: "a success", status: 200, headers: {} },
	])("passes $why through as is", async ({ status, headers }) => {
		const original = new Response("{}", { status, headers });

		const response = await fetchMutation(
			async () => original,
			actionRequest(),
			undefined,
			currentUrl,
		);

		expect(response).toBe(original);
	});

	test("rethrows a cancelled request", async () => {
		const controller = new AbortController();
		const request = new Request("https://sendou.ink/lfg/new.data", {
			method: "POST",
			signal: controller.signal,
		});
		controller.abort();

		await expect(
			fetchMutation(
				async () => {
					throw new DOMException("Aborted", "AbortError");
				},
				request,
				undefined,
				currentUrl,
			),
		).rejects.toMatchObject({ name: "AbortError" });
	});

	test("leaves requests other than route actions alone", async () => {
		await expect(
			fetchMutation(
				failingFetch,
				"/api/chat/rooms/1/messages",
				{ method: "POST" },
				currentUrl,
			),
		).rejects.toThrow("Failed to fetch");
	});
});
