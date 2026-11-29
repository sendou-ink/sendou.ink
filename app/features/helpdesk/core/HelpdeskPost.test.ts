import { describe, expect, test } from "vitest";
import { HELPDESK_POST } from "../helpdesk-constants";
import * as HelpdeskPost from "./HelpdeskPost";

describe("HelpdeskPost.statusOf", () => {
	test.each([
		{
			why: "unassigned",
			resolvedAt: null,
			assignedUserId: null,
			expected: "OPEN",
		},
		{
			why: "assigned",
			resolvedAt: null,
			assignedUserId: 1,
			expected: "ASSIGNED",
		},
		{
			why: "resolved",
			resolvedAt: 100,
			assignedUserId: 1,
			expected: "RESOLVED",
		},
		{
			why: "resolved without an assignee",
			resolvedAt: 100,
			assignedUserId: null,
			expected: "RESOLVED",
		},
	])("$why → $expected", ({ resolvedAt, assignedUserId, expected }) => {
		expect(HelpdeskPost.statusOf({ resolvedAt, assignedUserId })).toBe(
			expected,
		);
	});
});

describe("HelpdeskPost.newPostBlockReason", () => {
	const max = HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE;

	test.each([
		{ why: "no open posts", openPostCount: 0, expected: null },
		{ why: "one below the limit", openPostCount: max - 1, expected: null },
		{ why: "at the limit", openPostCount: max, expected: "TOO_MANY_OPEN" },
	])("$why → $expected", ({ openPostCount, expected }) => {
		expect(HelpdeskPost.newPostBlockReason({ openPostCount })).toBe(expected);
	});
});
