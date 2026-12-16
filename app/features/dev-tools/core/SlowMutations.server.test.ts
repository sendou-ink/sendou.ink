import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as SlowMutations from "./SlowMutations.server";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	SlowMutations.setEnabled(false);
	vi.useRealTimers();
});

const isStillWaitingAfter = async (request: Request, ms: number) => {
	let isDone = false;
	const delayed = SlowMutations.delay(request).then(() => {
		isDone = true;
	});
	await vi.advanceTimersByTimeAsync(ms);
	const isWaiting = !isDone;
	await vi.runAllTimersAsync();
	await delayed;

	return isWaiting;
};

const requestTo = (path: string, method = "POST") =>
	new Request(`http://localhost:5173${path}`, { method });

describe("SlowMutations.delay", () => {
	test("delays a mutation server function call while on", async () => {
		SlowMutations.setEnabled(true);

		expect(
			await isStillWaitingAfter(requestTo("/_server/reportScore-1a2b"), 2000),
		).toBe(true);
	});

	test.each([
		{
			why: "switch off",
			path: "/_server/reportScore-1a2b",
			method: "POST",
			enabled: false,
		},
		{
			why: "query call",
			path: "/_server/data/sqMatch-1a2b",
			method: "GET",
			enabled: true,
		},
		{
			why: "resource route post",
			path: "/presence/activity",
			method: "POST",
			enabled: true,
		},
		{ why: "dev tools", path: "/dev/server", method: "POST", enabled: true },
	])("doesn't delay ($why)", async ({ path, method, enabled }) => {
		SlowMutations.setEnabled(enabled);

		expect(await isStillWaitingAfter(requestTo(path, method), 0)).toBe(false);
	});
});
