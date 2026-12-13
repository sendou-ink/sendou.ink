import { subHours } from "date-fns";
import { describe, expect, test } from "vitest";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import * as HelpdeskRecap from "./HelpdeskRecap";

const NOW = new Date("2026-12-02T15:00:00Z");
const hoursAgo = (hours: number) =>
	dateToDatabaseTimestamp(subHours(NOW, hours));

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

const build = (
	posts: HelpdeskRecap.RecapPost[],
	unvalidatedImageCount = 0,
	lastDayUserReportCount = 0,
) =>
	HelpdeskRecap.build({
		posts,
		unvalidatedImageCount,
		lastDayUserReportCount,
		now: NOW,
		categoryName: (category) => `Category ${category}`,
	});

const fieldValue = (embed: ReturnType<typeof build>, namePrefix: string) =>
	embed.fields.find((field) => field.name.startsWith(namePrefix))?.value;

describe("HelpdeskRecap.build", () => {
	test("an empty queue still posts the counts, without the post lists", () => {
		const embed = build([]);

		expect(embed.fields).toEqual([
			{ name: "Open requests", value: "0 (0 unassigned)" },
			{ name: "Images waiting for validation", value: "0" },
			{ name: "User reports in the last 24h", value: "0" },
		]);
	});

	test("counts open and unassigned posts, the waiting images and the day's user reports", () => {
		const embed = build(
			[
				post({ id: 1 }),
				post({ id: 2, assignedUserId: STAFF_ID, isEscalated: true }),
				post({ id: 3, assignedUserId: STAFF_ID }),
			],
			4,
			2,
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
				lastMessage: { authorUserId: REQUESTER_ID, createdAt: hoursAgo(5) },
			}),
			post({
				id: 2,
				lastMessage: { authorUserId: STAFF_ID, createdAt: hoursAgo(3) },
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
				lastMessage: { authorUserId: REQUESTER_ID, createdAt: hoursAgo(1) },
			}),
		);

		const lines = fieldValue(build(posts), "Requester wrote last (10)")?.split(
			"\n",
		);

		expect(lines).toHaveLength(9);
		expect(lines?.at(-1)).toBe("…and 2 more");
	});
});
