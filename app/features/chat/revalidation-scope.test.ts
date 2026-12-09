import type { ShouldRevalidateFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	holdRevalidations,
	holdRevalidationsDuring,
	isBroadcastRevalidation,
	isRevalidationWithinScope,
	isSubmissionWithinScope,
	revalidateWithScope,
	scheduleBroadcastRevalidation,
} from "./revalidation-scope";

const PENDING_REVALIDATION_STALE_MS = 30 * 1000;

const revalidationArgs = () =>
	({
		currentUrl: new URL("https://sendou.ink/to/1/brackets"),
		nextUrl: new URL("https://sendou.ink/to/1/brackets"),
		defaultShouldRevalidate: true,
		formMethod: undefined,
	}) as unknown as ShouldRevalidateFunctionArgs;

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
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			true,
		);

		resolve();
		await flushMicrotasks();
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);
	});

	test("no scope is active for an unscoped revalidation", async () => {
		const { promise, resolve } = deferred();

		revalidateWithScope(() => promise, undefined);
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);

		resolve();
		await flushMicrotasks();
	});

	test("a scoped revalidation does not narrow an unscoped one in flight", async () => {
		const unscoped = deferred();
		const scoped = deferred();

		revalidateWithScope(() => unscoped.promise, undefined);
		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);

		unscoped.resolve();
		scoped.resolve();
		await flushMicrotasks();
	});

	test("an unscoped revalidation broadens a scoped one in flight", async () => {
		const scoped = deferred();
		const unscoped = deferred();

		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		revalidateWithScope(() => unscoped.promise, undefined);
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);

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
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			true,
		);

		resolve();
	});

	test("an absorbed unscoped broadcast widens the scheduled scope", () => {
		const { promise, resolve } = deferred();

		scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
		scheduleBroadcastRevalidation(() => promise, undefined);

		vi.runAllTimers();
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);

		resolve();
	});

	test("absorbed broadcasts of nested scopes widen to the wider one", () => {
		const { promise, resolve } = deferred();

		scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
		scheduleBroadcastRevalidation(() => promise, "BRACKET_PROGRESS");

		vi.runAllTimers();
		expect(
			isRevalidationWithinScope(revalidationArgs(), "BRACKET_PROGRESS"),
		).toBe(true);
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);

		resolve();
	});

	test("a wider scoped broadcast widens a narrower revalidation still in flight", async () => {
		await vi.runAllTimersAsync();

		const scoped = deferred();
		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		revalidateWithScope(() => Promise.resolve(), "BRACKET_PROGRESS");

		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);
		expect(
			isRevalidationWithinScope(revalidationArgs(), "BRACKET_PROGRESS"),
		).toBe(true);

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
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);

		unscoped.resolve();
		await vi.runAllTimersAsync();
	});

	test("a scope left stuck by a never settling revalidation is forgotten once stale", async () => {
		// let anything still in flight from an earlier test settle first
		await vi.runAllTimersAsync();

		const neverSettles = new Promise<void>(() => {});

		// a revalidation interrupted by a navigation never settles
		revalidateWithScope(() => neverSettles, "MATCH_RESULTS");
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			true,
		);

		await vi.advanceTimersByTimeAsync(PENDING_REVALIDATION_STALE_MS);

		const unscoped = deferred();
		scheduleBroadcastRevalidation(() => unscoped.promise, undefined);
		vi.runAllTimers();
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);

		unscoped.resolve();
		await vi.runAllTimersAsync();

		const scoped = deferred();
		scheduleBroadcastRevalidation(() => scoped.promise, "MATCH_RESULTS");
		vi.runAllTimers();
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			true,
		);

		scoped.resolve();
		await vi.runAllTimersAsync();
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);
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
		expect(isRevalidationWithinScope(revalidationArgs(), "MATCH_RESULTS")).toBe(
			false,
		);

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

describe("isBroadcastRevalidation", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test.each([
		{ why: "unscoped", scope: undefined },
		{ why: "match results scoped", scope: "MATCH_RESULTS" as const },
	])(
		"is true while a $why broadcast revalidation is in flight and false after",
		async ({ scope }) => {
			const { promise, resolve } = deferred();

			scheduleBroadcastRevalidation(() => promise, scope);
			vi.runAllTimers();
			expect(isBroadcastRevalidation(revalidationArgs())).toBe(true);

			resolve();
			await vi.runAllTimersAsync();
			expect(isBroadcastRevalidation(revalidationArgs())).toBe(false);
		},
	);

	test.each([
		{
			why: "a navigation",
			args: { nextUrl: new URL("https://sendou.ink/to/1/teams") },
		},
		{ why: "a submission", args: { formMethod: "POST" as const } },
	])("is false for $why during a broadcast revalidation", async ({ args }) => {
		const { promise, resolve } = deferred();

		revalidateWithScope(() => promise, undefined);
		expect(isBroadcastRevalidation({ ...revalidationArgs(), ...args })).toBe(
			false,
		);

		resolve();
		await vi.runAllTimersAsync();
	});

	test("is false once a never settling broadcast revalidation is stale", async () => {
		revalidateWithScope(() => new Promise<void>(() => {}), undefined);
		expect(isBroadcastRevalidation(revalidationArgs())).toBe(true);

		await vi.advanceTimersByTimeAsync(PENDING_REVALIDATION_STALE_MS);
		expect(isBroadcastRevalidation(revalidationArgs())).toBe(false);
	});
});

describe("isSubmissionWithinScope", () => {
	test.each([
		{
			why: "match results answer within match results",
			actionResult: { revalidateScope: "MATCH_RESULTS" },
			scope: "MATCH_RESULTS",
			expected: true,
		},
		{
			why: "match results answer within bracket progress",
			actionResult: { revalidateScope: "MATCH_RESULTS" },
			scope: "BRACKET_PROGRESS",
			expected: true,
		},
		{
			why: "bracket progress answer within match results",
			actionResult: { revalidateScope: "BRACKET_PROGRESS" },
			scope: "MATCH_RESULTS",
			expected: false,
		},
		{
			why: "null answer",
			actionResult: null,
			scope: "BRACKET_PROGRESS",
			expected: false,
		},
		{
			why: "a revalidation",
			actionResult: undefined,
			scope: "BRACKET_PROGRESS",
			expected: false,
		},
	] as const)("$why: $expected", ({ actionResult, scope, expected }) => {
		expect(
			isSubmissionWithinScope(
				{ ...revalidationArgs(), formMethod: "POST", actionResult },
				scope,
			),
		).toBe(expected);
	});
});
