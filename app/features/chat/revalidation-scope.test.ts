import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as lobbyQueries from "~/features/lobbies/api/lobby-queries";
import * as sqMatchQueries from "~/features/sendouq-match/api/q-match-queries";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import * as matchQueries from "~/features/tournament-match/api/tournament-match-queries";
import {
	holdRevalidations,
	revalidateWithScope,
	scheduleBroadcastRevalidation,
	skipsRevalidationInFlight,
} from "./revalidation-scope";

const PENDING_REVALIDATION_STALE_MS = 30 * 1000;

/** Skips revalidations within `BRACKET_PROGRESS`. */
const TOURNAMENT_LAYOUT_QUERY = tournamentQueries.tournamentLayout.key;
/** Skips revalidations within `MATCH_RESULTS`. */
const BRACKETS_STATE_QUERY = tournamentQueries.tournamentBracketsState.key;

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
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(true);

		resolve();
		await flushMicrotasks();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);
	});

	test("no scope is active for an unscoped revalidation", async () => {
		const { promise, resolve } = deferred();

		revalidateWithScope(() => promise, undefined);
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);

		resolve();
		await flushMicrotasks();
	});

	test("a scoped revalidation does not narrow an unscoped one in flight", async () => {
		const unscoped = deferred();
		const scoped = deferred();

		revalidateWithScope(() => unscoped.promise, undefined);
		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);

		unscoped.resolve();
		scoped.resolve();
		await flushMicrotasks();
	});

	test("an unscoped revalidation broadens a scoped one in flight", async () => {
		const scoped = deferred();
		const unscoped = deferred();

		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		revalidateWithScope(() => unscoped.promise, undefined);
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);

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
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(true);

		resolve();
	});

	test("an absorbed unscoped broadcast widens the scheduled scope", () => {
		const { promise, resolve } = deferred();

		scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
		scheduleBroadcastRevalidation(() => promise, undefined);

		vi.runAllTimers();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);

		resolve();
	});

	test("absorbed broadcasts of nested scopes widen to the wider one", () => {
		const { promise, resolve } = deferred();

		scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
		scheduleBroadcastRevalidation(() => promise, "BRACKET_PROGRESS");

		vi.runAllTimers();
		expect(skipsRevalidationInFlight(TOURNAMENT_LAYOUT_QUERY)).toBe(true);
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);

		resolve();
	});

	test.each([
		{ key: matchQueries.tournamentMatchDetails.key },
		{ key: matchQueries.tournamentScannedTimelines.key },
		{ key: sqMatchQueries.sqMatchDetails.key },
		{ key: lobbyQueries.lobbyView.key },
		{ key: lobbyQueries.lobbyChatRooms.key },
		{ key: lobbyQueries.lobbyScannedTimelines.key },
	])(
		"a reported weapon leaves $key as it was, a reported result doesn't",
		({ key }) => {
			const { promise, resolve } = deferred();

			scheduleBroadcastRevalidation(() => promise, "REPORTED_WEAPONS");
			vi.runAllTimers();
			expect(skipsRevalidationInFlight(key)).toBe(true);

			scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
			vi.runAllTimers();
			expect(skipsRevalidationInFlight(key)).toBe(false);

			resolve();
		},
	);

	test.each([
		{ key: matchQueries.tournamentMatchChatRooms.key },
		{ key: sqMatchQueries.sqMatchChatRooms.key },
	])(
		"a reported result leaves $key as it was, a set ending doesn't",
		({ key }) => {
			const { promise, resolve } = deferred();

			scheduleBroadcastRevalidation(() => promise, "MATCH_RESULTS");
			vi.runAllTimers();
			expect(skipsRevalidationInFlight(key)).toBe(true);

			scheduleBroadcastRevalidation(() => promise, "BRACKET_PROGRESS");
			vi.runAllTimers();
			expect(skipsRevalidationInFlight(key)).toBe(false);

			resolve();
		},
	);

	test("a wider scoped broadcast widens a narrower revalidation still in flight", async () => {
		await vi.runAllTimersAsync();

		const scoped = deferred();
		revalidateWithScope(() => scoped.promise, "MATCH_RESULTS");
		revalidateWithScope(() => Promise.resolve(), "BRACKET_PROGRESS");

		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);
		expect(skipsRevalidationInFlight(TOURNAMENT_LAYOUT_QUERY)).toBe(true);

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
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);

		unscoped.resolve();
		await vi.runAllTimersAsync();
	});

	test("a scope left stuck by a never settling revalidation is forgotten once stale", async () => {
		// let anything still in flight from an earlier test settle first
		await vi.runAllTimersAsync();

		const neverSettles = new Promise<void>(() => {});

		// a revalidation interrupted by a navigation never settles
		revalidateWithScope(() => neverSettles, "MATCH_RESULTS");
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(true);

		await vi.advanceTimersByTimeAsync(PENDING_REVALIDATION_STALE_MS);

		const unscoped = deferred();
		scheduleBroadcastRevalidation(() => unscoped.promise, undefined);
		vi.runAllTimers();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);

		unscoped.resolve();
		await vi.runAllTimersAsync();

		const scoped = deferred();
		scheduleBroadcastRevalidation(() => scoped.promise, "MATCH_RESULTS");
		vi.runAllTimers();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(true);

		scoped.resolve();
		await vi.runAllTimersAsync();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);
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

	test("revalidations requested during the hold collapse into one", () => {
		const revalidate = vi.fn(() => Promise.resolve());

		const release = holdRevalidations();
		revalidateWithScope(revalidate, "MATCH_RESULTS");
		revalidateWithScope(revalidate, "MATCH_RESULTS");

		release();
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("a deferred revalidation of another scope widens to unscoped", async () => {
		const revalidation = deferred();

		const release = holdRevalidations();
		revalidateWithScope(() => revalidation.promise, "MATCH_RESULTS");
		revalidateWithScope(() => revalidation.promise, undefined);

		release();
		expect(skipsRevalidationInFlight(BRACKETS_STATE_QUERY)).toBe(false);

		revalidation.resolve();
		await flushMicrotasks();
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
