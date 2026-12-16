import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	holdRevalidations,
	holdRevalidationsDuring,
	revalidateWithScope,
	scheduleBroadcastRevalidation,
	skipsRevalidationInFlight,
	skipsSubmissionRevalidation,
} from "./revalidation-scope";

const PENDING_REVALIDATION_STALE_MS = 30 * 1000;

/** Skips revalidations within `BRACKET_PROGRESS`. */
const TOURNAMENT_DATA_ROUTE = "features/tournament/routes/to.$id";
/** Skips revalidations within `MATCH_RESULTS`. */
const BRACKETS_STATE_ROUTE = "features/tournament/routes/to.$id.layout";

const deferred = () => {
	let resolve!: () => void;
	const promise = new Promise<void>((res) => {
		resolve = res;
	});
	return { promise, resolve };
};

const flushMicrotasks = () => new Promise<void>((res) => setTimeout(res));

describe("revalidateWithScope", () => {
	test("scope is active while a scoped revalidation is in flight and cleared after", async () => {
		const { promise, resolve } = deferred();

		revalidateWithScope(() => promise, "MATCH_RESULTS");
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(true);

		resolve();
		await flushMicrotasks();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);
	});

	test("no scope is active for an unscoped revalidation", async () => {
		const { promise, resolve } = deferred();

		revalidateWithScope(() => promise, undefined);
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);

		resolve();
		await flushMicrotasks();
	});

	test("a scoped revalidation does not narrow an unscoped one in flight", async () => {
		const unscoped = deferred();
		const scoped = deferred();

		revalidateWithScope(() => unscoped.promise, undefined);
		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);

		unscoped.resolve();
		scoped.resolve();
		await flushMicrotasks();
	});

	test("an unscoped revalidation broadens a scoped one in flight", async () => {
		const scoped = deferred();
		const unscoped = deferred();

		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		revalidateWithScope(() => unscoped.promise, undefined);
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);

		scoped.resolve();
		unscoped.resolve();
		await flushMicrotasks();
	});
});

describe("scheduleBroadcastRevalidation", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.runAllTimers();
		vi.useRealTimers();
	});

	test("revalidates once after a delay instead of immediately", () => {
		const revalidate = vi.fn(() => Promise.resolve());

		scheduleBroadcastRevalidation(revalidate, undefined);
		expect(revalidate).not.toHaveBeenCalled();

		vi.runAllTimers();
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("broadcasts arriving while one is scheduled are absorbed into it", () => {
		const revalidate = vi.fn(() => Promise.resolve());

		scheduleBroadcastRevalidation(revalidate, undefined);
		scheduleBroadcastRevalidation(revalidate, undefined);
		scheduleBroadcastRevalidation(revalidate, undefined);

		vi.runAllTimers();
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("same-scope broadcasts keep the scope active during the revalidation", () => {
		const { promise, resolve } = deferred();

		scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
		scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");

		vi.runAllTimers();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(true);

		resolve();
	});

	test("an absorbed unscoped broadcast widens the scheduled scope", () => {
		const { promise, resolve } = deferred();

		scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
		scheduleBroadcastRevalidation(() => promise, undefined);

		vi.runAllTimers();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);

		resolve();
	});

	test("absorbed broadcasts of nested scopes widen to the wider one", () => {
		const { promise, resolve } = deferred();

		scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
		scheduleBroadcastRevalidation(() => promise, "BRACKET_PROGRESS");

		vi.runAllTimers();
		expect(skipsRevalidationInFlight(TOURNAMENT_DATA_ROUTE)).toBe(true);
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);

		resolve();
	});

	test("a wider scoped broadcast widens a narrower revalidation still in flight", async () => {
		await vi.runAllTimersAsync();

		const scoped = deferred();
		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		revalidateWithScope(() => Promise.resolve(), "BRACKET_PROGRESS");

		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);
		expect(skipsRevalidationInFlight(TOURNAMENT_DATA_ROUTE)).toBe(true);

		scoped.resolve();
		await vi.runAllTimersAsync();
	});

	test("a scoped broadcast does not narrow an unscoped revalidation still in flight", async () => {
		// let anything still in flight from an earlier test settle first
		await vi.runAllTimersAsync();

		const unscoped = deferred();
		revalidateWithScope(() => unscoped.promise, undefined);

		scheduleBroadcastRevalidation(() => Promise.resolve(), "MATCH_RESULTS");
		vi.runAllTimers();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);

		unscoped.resolve();
		await vi.runAllTimersAsync();
	});

	test("a scope left stuck by a never settling revalidation is forgotten once stale", async () => {
		// let anything still in flight from an earlier test settle first
		await vi.runAllTimersAsync();

		const neverSettles = new Promise<void>(() => {});

		// a revalidation interrupted by a navigation never settles
		revalidateWithScope(() => neverSettles, "MATCH_RESULTS");
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(true);

		await vi.advanceTimersByTimeAsync(PENDING_REVALIDATION_STALE_MS);

		const unscoped = deferred();
		scheduleBroadcastRevalidation(() => unscoped.promise, undefined);
		vi.runAllTimers();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);

		unscoped.resolve();
		await vi.runAllTimersAsync();

		const scoped = deferred();
		scheduleBroadcastRevalidation(() => scoped.promise, "MATCH_RESULTS");
		vi.runAllTimers();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(true);

		scoped.resolve();
		await vi.runAllTimersAsync();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);
	});
});

describe("holdRevalidationsDuring", () => {
	test("a revalidation requested during a submission runs once it has settled", async () => {
		const submission = deferred();
		const revalidate = vi.fn(() => Promise.resolve());

		const held = holdRevalidationsDuring(() => submission.promise);
		revalidateWithScope(revalidate, undefined);
		expect(revalidate).not.toHaveBeenCalled();

		submission.resolve();
		await held;
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("revalidations requested during a submission collapse into one", async () => {
		const submission = deferred();
		const revalidate = vi.fn(() => Promise.resolve());

		const held = holdRevalidationsDuring(() => submission.promise);
		revalidateWithScope(revalidate, "MATCH_RESULTS");
		revalidateWithScope(revalidate, "MATCH_RESULTS");

		submission.resolve();
		await held;
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("a deferred revalidation of another scope widens to unscoped", async () => {
		const submission = deferred();
		const revalidation = deferred();

		const held = holdRevalidationsDuring(() => submission.promise);
		revalidateWithScope(() => revalidation.promise, "MATCH_RESULTS");
		revalidateWithScope(() => revalidation.promise, undefined);

		submission.resolve();
		await held;
		expect(skipsRevalidationInFlight(BRACKETS_STATE_ROUTE)).toBe(false);

		revalidation.resolve();
		await flushMicrotasks();
	});

	test("the hold lasts until every overlapping submission has settled", async () => {
		const first = deferred();
		const second = deferred();
		const revalidate = vi.fn(() => Promise.resolve());

		const firstHeld = holdRevalidationsDuring(() => first.promise);
		const secondHeld = holdRevalidationsDuring(() => second.promise);
		revalidateWithScope(revalidate, undefined);

		first.resolve();
		await firstHeld;
		expect(revalidate).not.toHaveBeenCalled();

		second.resolve();
		await secondHeld;
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("a failing submission releases the hold", async () => {
		const revalidate = vi.fn(() => Promise.resolve());

		const held = holdRevalidationsDuring(() =>
			Promise.reject(new Error("network")),
		);
		revalidateWithScope(revalidate, undefined);

		await expect(held).rejects.toThrow("network");
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("nothing is held outside a submission", () => {
		const revalidate = vi.fn(() => Promise.resolve());

		revalidateWithScope(revalidate, undefined);
		expect(revalidate).toHaveBeenCalledTimes(1);
	});
});

describe("holdRevalidations", () => {
	test("a revalidation requested during the hold runs on release", () => {
		const revalidate = vi.fn(() => Promise.resolve());

		const release = holdRevalidations();
		revalidateWithScope(revalidate, undefined);
		expect(revalidate).not.toHaveBeenCalled();

		release();
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("releasing twice does not release another hold", () => {
		const revalidate = vi.fn(() => Promise.resolve());

		const release = holdRevalidations();
		const otherRelease = holdRevalidations();
		revalidateWithScope(revalidate, undefined);

		release();
		release();
		expect(revalidate).not.toHaveBeenCalled();

		otherRelease();
		expect(revalidate).toHaveBeenCalledTimes(1);
	});
});

describe("skipsSubmissionRevalidation", () => {
	test.each([
		{
			why: "match results leave the brackets' state",
			actionResult: { revalidateScope: "MATCH_RESULTS" },
			routeId: BRACKETS_STATE_ROUTE,
			expected: true,
		},
		{
			why: "match results leave the tournament's data",
			actionResult: { revalidateScope: "MATCH_RESULTS" },
			routeId: TOURNAMENT_DATA_ROUTE,
			expected: true,
		},
		{
			why: "bracket progress changes the brackets' state",
			actionResult: { revalidateScope: "BRACKET_PROGRESS" },
			routeId: BRACKETS_STATE_ROUTE,
			expected: false,
		},
		{
			why: "bracket progress leaves the tournament's data",
			actionResult: { revalidateScope: "BRACKET_PROGRESS" },
			routeId: TOURNAMENT_DATA_ROUTE,
			expected: true,
		},
		{
			why: "null answer",
			actionResult: null,
			routeId: TOURNAMENT_DATA_ROUTE,
			expected: false,
		},
		{
			why: "an answer without a scope",
			actionResult: { ok: true },
			routeId: TOURNAMENT_DATA_ROUTE,
			expected: false,
		},
		{
			why: "a route no scope leaves unchanged",
			actionResult: { revalidateScope: "MATCH_RESULTS" },
			routeId: "features/tournament-match/routes/to.$id.matches.$mid",
			expected: false,
		},
	])("$why: $expected", ({ actionResult, routeId, expected }) => {
		expect(skipsSubmissionRevalidation(routeId, actionResult)).toBe(expected);
	});
});
