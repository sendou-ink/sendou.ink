import { subDays, subMonths } from "date-fns";
import { describe, expect, test } from "vitest";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import * as SendouQMatch from "./SendouQMatch";

const ALPHA_ID = 1;
const BRAVO_ID = 2;

function matchWith(winners: Array<number | null>) {
	return {
		groupAlpha: { id: ALPHA_ID },
		groupBravo: { id: BRAVO_ID },
		mapList: winners.map((winnerGroupId) => ({ winnerGroupId })),
	};
}

describe("SendouQMatch.score()", () => {
	test("no maps reported yet", () => {
		const result = SendouQMatch.score(
			matchWith([null, null, null, null, null, null, null]),
		);

		expect(result.alphaWins).toBe(0);
		expect(result.bravoWins).toBe(0);
		expect(result.isDecisive).toBe(false);
	});

	test("ongoing, no side has enough wins", () => {
		const result = SendouQMatch.score(
			matchWith([ALPHA_ID, BRAVO_ID, ALPHA_ID, null, null, null, null]),
		);

		expect(result.alphaWins).toBe(2);
		expect(result.bravoWins).toBe(1);
		expect(result.isDecisive).toBe(false);
	});

	test("decisive when a side reaches mapsToWin", () => {
		const result = SendouQMatch.score(
			matchWith([ALPHA_ID, ALPHA_ID, ALPHA_ID, ALPHA_ID, null, null, null]),
		);

		expect(result.alphaWins).toBe(result.mapsToWin);
		expect(result.isDecisive).toBe(true);
	});
});

describe("SendouQMatch.currentGameNumber()", () => {
	const A = ALPHA_ID;
	const B = BRAVO_ID;

	test.each([
		{
			why: "no maps reported",
			winners: [null, null, null, null, null, null, null],
			expected: 1,
		},
		{
			why: "first map reported",
			winners: [A, null, null, null, null, null, null],
			expected: 2,
		},
		{
			why: "set-ending map awaiting confirmation",
			winners: [A, A, A, A, null, null, null],
			expected: 4,
		},
		{
			why: "decided on the last map",
			winners: [A, B, A, B, A, B, A],
			expected: 7,
		},
	])("$why", ({ winners, expected }) => {
		expect(SendouQMatch.currentGameNumber(matchWith(winners))).toBe(expected);
	});
});

describe("SendouQMatch.canSeeFriendCodes()", () => {
	const recent = dateToDatabaseTimestamp(subDays(new Date(), 1));
	const old = dateToDatabaseTimestamp(subMonths(new Date(), 2));

	test.each([
		{
			why: "participant, recent",
			createdAt: recent,
			isParticipant: true,
			isStaff: false,
			expected: true,
		},
		{
			why: "participant, old",
			createdAt: old,
			isParticipant: true,
			isStaff: false,
			expected: false,
		},
		{
			why: "staff, old",
			createdAt: old,
			isParticipant: false,
			isStaff: true,
			expected: true,
		},
		{
			why: "outsider, recent",
			createdAt: recent,
			isParticipant: false,
			isStaff: false,
			expected: false,
		},
	])("$why", ({ createdAt, isParticipant, isStaff, expected }) => {
		expect(
			SendouQMatch.canSeeFriendCodes({
				matchCreatedAt: createdAt,
				isParticipant,
				isStaff,
			}),
		).toBe(expected);
	});
});

describe("SendouQMatch.currentMap()", () => {
	test.each([
		{
			why: "the first map without a winner",
			winners: [ALPHA_ID, null, null],
			expected: 1,
		},
		{
			why: "none once every map has one",
			winners: [ALPHA_ID, BRAVO_ID],
			expected: undefined,
		},
	])("$why", ({ winners, expected }) => {
		const match = {
			mapList: winners.map((winnerGroupId, id) => ({ id, winnerGroupId })),
		};

		expect(SendouQMatch.currentMap(match)?.id).toBe(expected);
	});
});

describe("SendouQMatch.guessMapReport()", () => {
	const REPORTER_ID = 10;
	const REPORTED_AT = 1_000;

	const guessedMatch = (winners: Array<number | null>) => {
		const mapList = winners.map((winnerGroupId, index) => ({
			id: index,
			winnerGroupId,
			reportedAt: winnerGroupId === null ? null : 1,
			reportedByUserId: winnerGroupId === null ? null : 1,
		}));

		return {
			groupAlpha: { id: ALPHA_ID },
			groupBravo: { id: BRAVO_ID },
			mapList,
		};
	};

	const report = (reportedCount: number) => ({
		winnerId: ALPHA_ID,
		reportedCount,
		reportedByUserId: REPORTER_ID,
		reportedAt: REPORTED_AT,
	});

	test("reports the map being played and moves on to the next", () => {
		const match = guessedMatch([BRAVO_ID, null, null, null, null, null, null]);

		SendouQMatch.guessMapReport(match, report(1));

		expect(match.mapList[1]).toEqual({
			id: 1,
			winnerGroupId: ALPHA_ID,
			reportedAt: REPORTED_AT,
			reportedByUserId: REPORTER_ID,
		});
		expect(SendouQMatch.currentMap(match)?.id).toBe(2);
	});

	test.each([
		{ why: "a stale report", winners: [BRAVO_ID, null], reportedCount: 0 },
		{
			why: "a report confirming a decisive score",
			winners: [ALPHA_ID, ALPHA_ID, ALPHA_ID, ALPHA_ID, null, null, null],
			reportedCount: 4,
		},
	])("leaves $why alone", ({ winners, reportedCount }) => {
		const match = guessedMatch(winners);
		const before = structuredClone(match);

		SendouQMatch.guessMapReport(match, report(reportedCount));

		expect(match).toEqual(before);
	});
});

describe("SendouQMatch.guessMapReportUndo()", () => {
	const reportedMatch = () => {
		const mapList = [ALPHA_ID, BRAVO_ID, null].map((winnerGroupId, index) => ({
			id: index,
			winnerGroupId,
			reportedAt: winnerGroupId === null ? null : 5,
			reportedByUserId: winnerGroupId === null ? null : 7,
		}));

		return {
			groupAlpha: { id: ALPHA_ID },
			groupBravo: { id: BRAVO_ID },
			mapList,
		};
	};

	test("clears the latest map's winner, making it the one played again", () => {
		const match = reportedMatch();

		SendouQMatch.guessMapReportUndo(match, {
			mapIndex: 1,
			clearsReport: false,
		});

		expect(match.mapList[1]).toEqual({
			id: 1,
			winnerGroupId: null,
			reportedAt: 5,
			reportedByUserId: 7,
		});
		expect(SendouQMatch.currentMap(match)?.id).toBe(1);
	});

	test("clears the report too when undoing the deciding report", () => {
		const match = reportedMatch();

		SendouQMatch.guessMapReportUndo(match, { mapIndex: 1, clearsReport: true });

		expect(match.mapList[1]).toMatchObject({
			reportedAt: null,
			reportedByUserId: null,
		});
	});

	test("leaves a map that isn't the latest reported alone", () => {
		const match = reportedMatch();
		const before = structuredClone(match);

		SendouQMatch.guessMapReportUndo(match, {
			mapIndex: 0,
			clearsReport: false,
		});

		expect(match).toEqual(before);
	});
});
