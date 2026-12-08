import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as SlowLoaders from "./SlowLoaders.server";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	SlowLoaders.setEnabled(false);
	vi.useRealTimers();
});

const isStillWaitingAfter = async (request: Request, ms: number) => {
	let isDone = false;
	const delayed = SlowLoaders.delay(request).then(() => {
		isDone = true;
	});
	await vi.advanceTimersByTimeAsync(ms);
	const isWaiting = !isDone;
	await vi.runAllTimersAsync();
	await delayed;

	return isWaiting;
};

const requestTo = (path: string, method = "GET") =>
	new Request(`http://localhost:5173${path}`, { method });

describe("SlowLoaders.delay", () => {
	test("delays a loader request while on", async () => {
		SlowLoaders.setEnabled(true);

		expect(await isStillWaitingAfter(requestTo("/to/1"), 2000)).toBe(true);
	});

	test.each([
		{ why: "switch off", path: "/to/1", method: "GET", enabled: false },
		{ why: "action", path: "/to/1", method: "POST", enabled: true },
		{ why: "dev tools", path: "/dev/server", method: "GET", enabled: true },
	])("doesn't delay ($why)", async ({ path, method, enabled }) => {
		SlowLoaders.setEnabled(enabled);

		expect(await isStillWaitingAfter(requestTo(path, method), 0)).toBe(false);
	});
});
