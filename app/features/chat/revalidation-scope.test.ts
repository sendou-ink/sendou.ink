import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as lobbyQueries from "~/features/lobbies/api/lobby-queries";
import * as scrimQueries from "~/features/scrims/api/scrim-match-queries";
import * as sqMatchQueries from "~/features/sendouq-match/api/q-match-queries";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import * as matchQueries from "~/features/tournament-match/api/tournament-match-queries";
import {
	holdRevalidations,
	mayHaveChanged,
	revalidateWithScope,
	scheduleBroadcastRevalidation,
} from "./revalidation-scope";

describe("mayHaveChanged", () => {
	test("an unscoped change touches every query", () => {
		expect(
			mayHaveChanged(tournamentQueries.tournamentLayout.key, undefined),
		).toBe(true);
	});

	test("a query without a scope of its own is touched by every change", () => {
		expect(
			mayHaveChanged(scrimQueries.scrimMatch.key, "REPORTED_WEAPONS"),
		).toBe(true);
	});

	test("a wider change than the one leaving a query as it was touches it", () => {
		const { tournamentLayout, tournamentBracketsState } = tournamentQueries;

		expect(mayHaveChanged(tournamentBracketsState.key, "MATCH_RESULTS")).toBe(
			false,
		);
		expect(
			mayHaveChanged(tournamentBracketsState.key, "BRACKET_PROGRESS"),
		).toBe(true);
		expect(mayHaveChanged(tournamentLayout.key, "MATCH_RESULTS")).toBe(false);
		expect(mayHaveChanged(tournamentLayout.key, "BRACKET_PROGRESS")).toBe(
			false,
		);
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
			expect(mayHaveChanged(key, "REPORTED_WEAPONS")).toBe(false);
			expect(mayHaveChanged(key, "MATCH_RESULTS")).toBe(true);
		},
	);

	test.each([
		{ key: matchQueries.tournamentMatchChatRooms.key },
		{ key: sqMatchQueries.sqMatchChatRooms.key },
	])(
		"a reported result leaves $key as it was, a set ending doesn't",
		({ key }) => {
			expect(mayHaveChanged(key, "MATCH_RESULTS")).toBe(false);
			expect(mayHaveChanged(key, "BRACKET_PROGRESS")).toBe(true);
		},
	);
});

describe("scheduleBroadcastRevalidation", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.runAllTimers();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	test("revalidates once after a delay instead of immediately", () => {
		const revalidate = vi.fn();

		scheduleBroadcastRevalidation(revalidate, { spreadMs: 100 });
		expect(revalidate).not.toHaveBeenCalled();

		vi.runAllTimers();
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test("the delay is at most the broadcast's spread", () => {
		vi.spyOn(Math, "random").mockReturnValue(0.99);
		const revalidate = vi.fn();

		scheduleBroadcastRevalidation(revalidate, { spreadMs: 40 });
		vi.advanceTimersByTime(30);
		expect(revalidate).not.toHaveBeenCalled();

		vi.advanceTimersByTime(10);
		expect(revalidate).toHaveBeenCalledTimes(1);
	});

	test.each([
		{
			why: "same scope",
			scopes: ["MATCH_RESULTS", "MATCH_RESULTS"] as const,
			expected: "MATCH_RESULTS",
		},
		{
			why: "nested scopes",
			scopes: ["MATCH_RESULTS", "BRACKET_PROGRESS"] as const,
			expected: "BRACKET_PROGRESS",
		},
		{
			why: "an unscoped one",
			scopes: ["MATCH_RESULTS", undefined] as const,
			expected: undefined,
		},
	])(
		"broadcasts arriving while one is scheduled are absorbed into it: $why",
		({ scopes, expected }) => {
			const revalidate = vi.fn();

			for (const scope of scopes) {
				scheduleBroadcastRevalidation(revalidate, { scope, spreadMs: 100 });
			}
			vi.runAllTimers();

			expect(revalidate).toHaveBeenCalledExactlyOnceWith(expected);
		},
	);
});

describe("holdRevalidations", () => {
	test("a revalidation requested during the hold runs on release", () => {
		const revalidate = vi.fn();

		const release = holdRevalidations();
		revalidateWithScope(revalidate, "MATCH_RESULTS");
		expect(revalidate).not.toHaveBeenCalled();

		release();
		expect(revalidate).toHaveBeenCalledExactlyOnceWith("MATCH_RESULTS");
	});

	test("revalidations requested during the hold collapse into one covering their scopes", () => {
		const revalidate = vi.fn();

		const release = holdRevalidations();
		revalidateWithScope(revalidate, "MATCH_RESULTS");
		revalidateWithScope(revalidate, undefined);

		release();
		expect(revalidate).toHaveBeenCalledExactlyOnceWith(undefined);
	});

	test("releasing twice does not release another hold", () => {
		const revalidate = vi.fn();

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
