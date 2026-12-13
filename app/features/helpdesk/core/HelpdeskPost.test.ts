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
		expect(
			HelpdeskPost.newPostBlockReason({ openPostCount, recentPostCount: 0 }),
		).toBe(expected);
	});

	test.each([
		{
			why: "one below the daily limit",
			recentPostCount: HELPDESK_POST.MAX_POSTS_PER_DAY - 1,
			expected: null,
		},
		{
			why: "at the daily limit",
			recentPostCount: HELPDESK_POST.MAX_POSTS_PER_DAY,
			expected: "TOO_MANY_RECENT",
		},
	])("$why → $expected", ({ recentPostCount, expected }) => {
		expect(
			HelpdeskPost.newPostBlockReason({ openPostCount: 0, recentPostCount }),
		).toBe(expected);
	});

	test.each([
		{
			why: "a finalized tournament",
			args: {
				openPostCount: 0,
				recentPostCount: 0,
				isTournamentFinalized: true,
			},
			expected: "TOURNAMENT_FINALIZED",
		},
		{
			why: "banned by the organization",
			args: {
				openPostCount: 0,
				recentPostCount: 0,
				isBannedByOrganization: true,
			},
			expected: "ORG_BANNED",
		},
		{
			why: "a finalized tournament before the open post limit",
			args: {
				openPostCount: 3,
				recentPostCount: 0,
				isTournamentFinalized: true,
			},
			expected: "TOURNAMENT_FINALIZED",
		},
	])("$why", ({ args, expected }) => {
		expect(HelpdeskPost.newPostBlockReason(args)).toBe(expected);
	});
});

describe("HelpdeskPost.handlerActionsOf", () => {
	const handlerId = 5;
	const otherHandlerId = 6;

	test.each([
		{
			why: "unassigned",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 0 },
			isAdmin: false,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ESCALATE"],
		},
		{
			why: "assigned to the handler",
			post: { resolvedAt: null, assignedUserId: handlerId, isEscalated: 0 },
			isAdmin: false,
			expected: ["UNASSIGN", "RESOLVE", "ESCALATE"],
		},
		{
			why: "assigned to another handler, taken over",
			post: {
				resolvedAt: null,
				assignedUserId: otherHandlerId,
				isEscalated: 0,
			},
			isAdmin: false,
			expected: ["ASSIGN_TO_ME", "UNASSIGN", "RESOLVE", "ESCALATE"],
		},
		{
			why: "escalated",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 1 },
			isAdmin: false,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "DEESCALATE"],
		},
		{
			why: "the admin doesn't escalate to themselves",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 0 },
			isAdmin: true,
			expected: ["ASSIGN_TO_ME", "RESOLVE"],
		},
		{
			why: "the admin can take an escalation off",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 1 },
			isAdmin: true,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "DEESCALATE"],
		},
		{
			why: "resolved",
			post: { resolvedAt: 100, assignedUserId: handlerId, isEscalated: 1 },
			isAdmin: false,
			expected: ["REOPEN"],
		},
		{
			why: "a tournament post isn't escalated to the site admin",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 0 },
			tournamentId: 1,
			isAdmin: false,
			expected: ["ASSIGN_TO_ME", "RESOLVE"],
		},
	])("$why", ({ post, tournamentId = null, isAdmin, expected }) => {
		expect(
			HelpdeskPost.handlerActionsOf(
				{ ...post, tournamentId },
				{ id: handlerId, isAdmin },
			),
		).toEqual(expected);
	});
});

describe("HelpdeskPost.sortUnresolvedForViewer", () => {
	const post = (
		id: number,
		{
			createdAt = id,
			isEscalated = 0,
			authorPatronTier = null,
		}: {
			createdAt?: number;
			isEscalated?: number;
			authorPatronTier?: number | null;
		} = {},
	) => ({ id, createdAt, isEscalated, authorPatronTier });

	const posts = [
		post(1, { createdAt: 300 }),
		post(2, { createdAt: 400, authorPatronTier: 2 }),
		post(3, { createdAt: 500, isEscalated: 1 }),
		post(4, { createdAt: 100, authorPatronTier: 1 }),
		post(5, { createdAt: 200 }),
	];

	test("staff get the oldest first", () => {
		expect(
			HelpdeskPost.sortUnresolvedForViewer(posts, { isAdmin: false }).map(
				(p) => p.id,
			),
		).toEqual([4, 5, 1, 2, 3]);
	});

	test("the admin gets escalated posts first, then supporters' posts, then the oldest", () => {
		expect(
			HelpdeskPost.sortUnresolvedForViewer(posts, { isAdmin: true }).map(
				(p) => p.id,
			),
		).toEqual([3, 2, 4, 5, 1]);
	});

	test("posts filed in the same second keep the order they were filed in", () => {
		expect(
			HelpdeskPost.sortUnresolvedForViewer(
				[post(9, { createdAt: 100 }), post(8, { createdAt: 100 })],
				{ isAdmin: false },
			).map((p) => p.id),
		).toEqual([8, 9]);
	});
});
