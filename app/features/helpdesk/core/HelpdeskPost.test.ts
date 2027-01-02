import { describe, expect, test } from "vitest";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { HELPDESK_POST, type HelpdeskCategory } from "../helpdesk-constants";
import * as HelpdeskPost from "./HelpdeskPost";

const RESOLVED_AT = Temporal.Instant.from("2026-12-02T15:00:00Z");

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
			resolvedAt: RESOLVED_AT,
			assignedUserId: 1,
			expected: "RESOLVED",
		},
		{
			why: "resolved without an assignee",
			resolvedAt: RESOLVED_AT,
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
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ADD_PARTICIPANT", "ESCALATE"],
		},
		{
			why: "assigned to the handler",
			post: { resolvedAt: null, assignedUserId: handlerId, isEscalated: 0 },
			isAdmin: false,
			expected: ["UNASSIGN", "RESOLVE", "ADD_PARTICIPANT", "ESCALATE"],
		},
		{
			why: "assigned to another handler, taken over",
			post: {
				resolvedAt: null,
				assignedUserId: otherHandlerId,
				isEscalated: 0,
			},
			isAdmin: false,
			expected: [
				"ASSIGN_TO_ME",
				"UNASSIGN",
				"RESOLVE",
				"ADD_PARTICIPANT",
				"ESCALATE",
			],
		},
		{
			why: "escalated",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 1 },
			isAdmin: false,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ADD_PARTICIPANT", "DEESCALATE"],
		},
		{
			why: "the admin doesn't escalate to themselves",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 0 },
			isAdmin: true,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ADD_PARTICIPANT"],
		},
		{
			why: "the admin can take an escalation off",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 1 },
			isAdmin: true,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ADD_PARTICIPANT", "DEESCALATE"],
		},
		{
			why: "resolved",
			post: {
				resolvedAt: RESOLVED_AT,
				assignedUserId: handlerId,
				isEscalated: 1,
			},
			isAdmin: false,
			expected: ["REOPEN"],
		},
		{
			why: "a tournament post isn't escalated to the site admin",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 0 },
			tournamentId: 1,
			isAdmin: false,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ADD_PARTICIPANT"],
		},
		{
			why: "a banned author's helpdesk access can be revoked",
			post: {
				resolvedAt: null,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "BANNED" as const,
			},
			isAdmin: false,
			expected: [
				"ASSIGN_TO_ME",
				"RESOLVE",
				"RESOLVE_AND_REVOKE_HELPDESK",
				"ADD_PARTICIPANT",
				"ESCALATE",
			],
		},
		{
			why: "an author whose helpdesk access is already revoked",
			post: {
				resolvedAt: null,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "HELPDESK_REVOKED" as const,
			},
			isAdmin: false,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ADD_PARTICIPANT", "ESCALATE"],
		},
		{
			why: "a resolved post by a banned author can still have the access revoked",
			post: {
				resolvedAt: RESOLVED_AT,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "BANNED" as const,
			},
			isAdmin: false,
			expected: ["REOPEN", "REVOKE_HELPDESK"],
		},
		{
			why: "a resolved post by an already revoked author is only reopened",
			post: {
				resolvedAt: RESOLVED_AT,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "HELPDESK_REVOKED" as const,
			},
			isAdmin: false,
			expected: ["REOPEN"],
		},
		{
			why: "the tournament helpdesk doesn't revoke site helpdesk access",
			post: {
				resolvedAt: null,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "BANNED" as const,
			},
			tournamentId: 1,
			isAdmin: false,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ADD_PARTICIPANT"],
		},
		{
			why: "a ban appeal is the admin's to answer",
			post: { resolvedAt: null, assignedUserId: null, isEscalated: 0 },
			category: "BAN_APPEAL" as const,
			isAdmin: true,
			expected: ["ASSIGN_TO_ME", "RESOLVE", "ADD_PARTICIPANT"],
		},
		{
			why: "the admin resolves a banned user's ban appeal revoking their access",
			post: {
				resolvedAt: null,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "BANNED" as const,
			},
			category: "BAN_APPEAL" as const,
			isAdmin: true,
			expected: [
				"ASSIGN_TO_ME",
				"RESOLVE",
				"RESOLVE_AND_REVOKE_HELPDESK",
				"ADD_PARTICIPANT",
			],
		},
		{
			why: "other staff only revoke the access of a banned user appealing",
			post: {
				resolvedAt: null,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "BANNED" as const,
			},
			category: "BAN_APPEAL" as const,
			isAdmin: false,
			expected: ["REVOKE_HELPDESK"],
		},
		{
			why: "other staff can do nothing to a ban appeal once access is revoked",
			post: {
				resolvedAt: null,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "HELPDESK_REVOKED" as const,
			},
			category: "BAN_APPEAL" as const,
			isAdmin: false,
			expected: [],
		},
		{
			why: "other staff don't reopen a resolved ban appeal",
			post: { resolvedAt: RESOLVED_AT, assignedUserId: null, isEscalated: 0 },
			category: "BAN_APPEAL" as const,
			isAdmin: false,
			expected: [],
		},
		{
			why: "other staff answer an appeal of an automatic ban like any post",
			post: {
				resolvedAt: null,
				assignedUserId: null,
				isEscalated: 0,
				authorBanStatus: "BANNED" as const,
			},
			category: "BAN_APPEAL" as const,
			isAuthorBannedByStaff: false,
			isAdmin: false,
			expected: [
				"ASSIGN_TO_ME",
				"RESOLVE",
				"RESOLVE_AND_REVOKE_HELPDESK",
				"ADD_PARTICIPANT",
				"ESCALATE",
			],
		},
		{
			why: "other staff reopen a ban appeal once its author is no longer banned",
			post: { resolvedAt: RESOLVED_AT, assignedUserId: null, isEscalated: 0 },
			category: "BAN_APPEAL" as const,
			isAuthorBannedByStaff: false,
			isAdmin: false,
			expected: ["REOPEN"],
		},
	])(
		"$why",
		({
			post,
			tournamentId = null,
			category = "OTHER" as HelpdeskCategory,
			isAuthorBannedByStaff = true,
			isAdmin,
			expected,
		}) => {
			expect(
				HelpdeskPost.handlerActionsOf(
					{ ...post, tournamentId, category, isAuthorBannedByStaff },
					{ id: handlerId, isAdmin },
				),
			).toEqual(expected);
		},
	);
});

describe("HelpdeskPost.answererIdsOf", () => {
	const handlerIds = [ADMIN_ID, 5, 6];

	test.each([
		{
			why: "a site post",
			tournamentId: null,
			category: "OTHER" as const,
			expected: handlerIds,
		},
		{
			why: "a ban appeal of a user staff banned",
			tournamentId: null,
			category: "BAN_APPEAL" as const,
			expected: [ADMIN_ID],
		},
		{
			why: "a ban appeal of an automatic ban",
			tournamentId: null,
			category: "BAN_APPEAL" as const,
			isAuthorBannedByStaff: false,
			expected: handlerIds,
		},
		{
			why: "a tournament post",
			tournamentId: 1,
			category: "OTHER" as const,
			expected: handlerIds,
		},
	])(
		"$why",
		({ tournamentId, category, isAuthorBannedByStaff = true, expected }) => {
			expect(
				HelpdeskPost.answererIdsOf(
					{ tournamentId, category, isAuthorBannedByStaff },
					handlerIds,
				),
			).toEqual(expected);
		},
	);
});

describe("HelpdeskPost.sortUnresolvedForViewer", () => {
	const post = (
		id: number,
		{
			createdAt = id,
			isEscalated = 0,
			authorPatronTier = null,
			category = "OTHER",
			isAuthorBannedByStaff = true,
		}: {
			createdAt?: number;
			isEscalated?: number;
			authorPatronTier?: number | null;
			category?: HelpdeskCategory;
			isAuthorBannedByStaff?: boolean;
		} = {},
	) => ({
		id,
		tournamentId: null,
		category,
		isAuthorBannedByStaff,
		createdAt: Temporal.Instant.fromEpochMilliseconds(createdAt),
		isEscalated,
		authorPatronTier,
	});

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

	test("the admin gets ban appeals first like escalated posts", () => {
		expect(
			HelpdeskPost.sortUnresolvedForViewer(
				[
					post(1, { createdAt: 100 }),
					post(2, { createdAt: 300, category: "BAN_APPEAL" }),
					post(3, { createdAt: 200, isEscalated: 1 }),
				],
				{ isAdmin: true },
			).map((p) => p.id),
		).toEqual([3, 2, 1]);
	});

	test("the admin gets an appeal of an automatic ban in the usual order", () => {
		expect(
			HelpdeskPost.sortUnresolvedForViewer(
				[
					post(1, { createdAt: 100 }),
					post(2, {
						createdAt: 300,
						category: "BAN_APPEAL",
						isAuthorBannedByStaff: false,
					}),
				],
				{ isAdmin: true },
			).map((p) => p.id),
		).toEqual([1, 2]);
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
