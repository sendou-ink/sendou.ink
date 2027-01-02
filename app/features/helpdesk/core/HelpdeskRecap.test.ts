import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as HelpdeskRecap from "./HelpdeskRecap";

const NOW = Temporal.Instant.from("2026-12-02T15:00:00Z");
const hoursAgo = (hours: number) => NOW.subtract({ hours });

const REQUESTER_ID = 10;
const STAFF_ID = 20;

const post = (
	overrides: Partial<HelpdeskRecap.RecapPost> = {},
): HelpdeskRecap.RecapPost => ({
	id: 1,
	authorId: REQUESTER_ID,
	category: "BUG_REPORT",
	assignedUserId: null,
	isEscalated: false,
	createdAt: hoursAgo(1),
	lastMessage: null,
	...overrides,
});

const nomineeIds = new Map<string, number>();
const nomineeId = (username: string) => {
	if (!nomineeIds.has(username)) nomineeIds.set(username, nomineeIds.size + 1);
	return nomineeIds.get(username)!;
};

const canceledMatch = (
	id: number,
	nominatedPerReport: string[][],
): HelpdeskRecap.RecapCanceledMatch => ({
	id,
	cancelReports: nominatedPerReport.map((usernames) => ({
		nominatedPlayers: usernames.map((username) => ({
			id: nomineeId(username),
			username,
		})),
	})),
});

const build = (
	posts: HelpdeskRecap.RecapPost[],
	{
		unvalidatedImageCount = 0,
		lastDayUserReportCount = 0,
		lastDayCanceledMatches = [],
	}: Partial<
		Pick<
			Parameters<typeof HelpdeskRecap.build>[0],
			| "unvalidatedImageCount"
			| "lastDayUserReportCount"
			| "lastDayCanceledMatches"
		>
	> = {},
) =>
	HelpdeskRecap.build({
		posts,
		unvalidatedImageCount,
		lastDayUserReportCount,
		lastDayCanceledMatches,
		categoryName: (category) => `Category ${category}`,
	});

const fieldValue = (embed: ReturnType<typeof build>, namePrefix: string) =>
	embed.fields.find((field) => field.name.startsWith(namePrefix))?.value;

describe("HelpdeskRecap.build", () => {
	beforeEach(() => {
		vi.setSystemTime(NOW.epochMilliseconds);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("an empty queue still posts the counts, without the post lists", () => {
		const embed = build([]);

		expect(embed.fields).toEqual([
			{ name: "Open requests", value: "0 (0 unassigned)" },
			{ name: "Images waiting for validation", value: "0" },
			{ name: "User reports in the last 24h", value: "0" },
			{ name: "SendouQ matches canceled in the last 24h", value: "0" },
		]);
	});

	test("counts open and unassigned posts, the waiting images and the day's user reports", () => {
		const embed = build(
			[
				post({ id: 1 }),
				post({ id: 2, assignedUserId: STAFF_ID, isEscalated: true }),
				post({ id: 3, assignedUserId: STAFF_ID }),
			],
			{ unvalidatedImageCount: 4, lastDayUserReportCount: 2 },
		);

		expect(fieldValue(embed, "Open requests")).toBe("3 (1 unassigned)");
		expect(fieldValue(embed, "Images waiting for validation")).toBe("4");
		expect(fieldValue(embed, "User reports in the last 24h")).toBe("2");
	});

	test("links the oldest open post with its age", () => {
		const embed = build([
			post({ id: 7, category: "QUESTION", createdAt: hoursAgo(50) }),
			post({ id: 8 }),
		]);

		expect(fieldValue(embed, "Oldest open request")).toBe(
			"[Category QUESTION #7](https://sendou.ink/helpdesk/7) · opened 2 days ago",
		);
	});

	test("lists the escalated posts with their age", () => {
		const embed = build([
			post({ id: 1, createdAt: hoursAgo(30) }),
			post({ id: 2, isEscalated: true, createdAt: hoursAgo(5) }),
		]);

		expect(fieldValue(embed, "Escalated to Sendou (1)")).toBe(
			"[Category BUG_REPORT #2](https://sendou.ink/helpdesk/2) · opened 5 hours ago",
		);
	});

	test("lists the posts where the requester wrote last, with how long ago", () => {
		const embed = build([
			post({
				id: 1,
				lastMessage: {
					authorUserId: REQUESTER_ID,
					createdAt: hoursAgo(5),
				},
			}),
			post({
				id: 2,
				lastMessage: {
					authorUserId: STAFF_ID,
					createdAt: hoursAgo(3),
				},
			}),
			post({ id: 3, lastMessage: null }),
		]);

		expect(fieldValue(embed, "Requester wrote last (1)")).toBe(
			"[Category BUG_REPORT #1](https://sendou.ink/helpdesk/1) · 5 hours ago",
		);
	});

	test("sums up the posts where the requester wrote last beyond the listed ones", () => {
		const posts = Array.from({ length: 10 }, (_, i) =>
			post({
				id: i + 1,
				lastMessage: {
					authorUserId: REQUESTER_ID,
					createdAt: hoursAgo(1),
				},
			}),
		);

		const lines = fieldValue(build(posts), "Requester wrote last (10)")?.split(
			"\n",
		);

		expect(lines).toHaveLength(9);
		expect(lines?.at(-1)).toBe("…and 2 more");
	});

	test("lists the day's canceled SendouQ matches with the players nominated by either team", () => {
		const embed = build([], {
			lastDayCanceledMatches: [
				canceledMatch(5, [["Alice"], ["Alice", "Bo_b"]]),
				canceledMatch(6, [[], []]),
			],
		});

		expect(
			fieldValue(embed, "SendouQ matches canceled in the last 24h (2)"),
		).toBe(
			[
				"[#5](https://sendou.ink/q/match/5) · nominated: Alice, Bo\\_b",
				"[#6](https://sendou.ink/q/match/6) · nobody nominated",
			].join("\n"),
		);
	});

	test("sums up the canceled matches that would push the list past Discord's field length limit", () => {
		const longNames = Array.from(
			{ length: 8 },
			(_, i) => `${String(i).repeat(16)}_${"x".repeat(15)}`,
		);
		const matches = Array.from({ length: 10 }, (_, i) =>
			canceledMatch(i + 1, [longNames.slice(0, 4), longNames.slice(4)]),
		);

		const value = fieldValue(
			build([], { lastDayCanceledMatches: matches }),
			"SendouQ matches canceled in the last 24h (10)",
		);
		const lines = value?.split("\n") ?? [];
		const listedCount = lines.length - 1;

		expect(value?.length).toBeLessThanOrEqual(1024);
		expect(listedCount).toBeLessThan(8);
		expect(lines.at(-1)).toBe(`…and ${10 - listedCount} more`);
	});
});
