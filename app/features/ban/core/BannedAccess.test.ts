import { describe, expect, test } from "vitest";
import * as BannedAccess from "./BannedAccess";

describe("BannedAccess.isOpenPath", () => {
	test.each([
		{ why: "suspended page", pathname: "/suspended", expected: true },
		{ why: "log out", pathname: "/auth/logout", expected: true },
		{ why: "helpdesk list", pathname: "/helpdesk", expected: true },
		{ why: "new helpdesk request", pathname: "/helpdesk/new", expected: true },
		{ why: "helpdesk post", pathname: "/helpdesk/12", expected: true },
		{ why: "chat room list", pathname: "/api/chat/rooms", expected: true },
		{
			why: "chat room messages",
			pathname: "/api/chat/rooms/5/messages",
			expected: true,
		},
		{ why: "live events", pathname: "/sse", expected: true },
		{
			why: "live event topics",
			pathname: "/sse/abc123/topics",
			expected: true,
		},
		{ why: "presence", pathname: "/sse/abc123/presence", expected: false },
		{ why: "notifications", pathname: "/api/notifications", expected: true },
		{ why: "front page", pathname: "/", expected: false },
		{ why: "tournament helpdesk", pathname: "/to/1/helpdesk", expected: false },
		{ why: "lookalike path", pathname: "/helpdesks", expected: false },
		{
			why: "custom chat images",
			pathname: "/api/chat/custom-images",
			expected: false,
		},
	])("$why: $pathname → $expected", ({ pathname, expected }) => {
		expect(
			BannedAccess.isOpenPath(pathname, { isHelpdeskRevoked: false }),
		).toBe(expected);
	});

	test.each([
		{ pathname: "/helpdesk", expected: false },
		{ pathname: "/helpdesk/12", expected: false },
		{ pathname: "/api/chat/rooms/5/messages", expected: false },
		{ pathname: "/sse", expected: false },
		{ pathname: "/suspended", expected: true },
		{ pathname: "/auth/logout", expected: true },
	])(
		"with the helpdesk revoked: $pathname → $expected",
		({ pathname, expected }) => {
			expect(
				BannedAccess.isOpenPath(pathname, { isHelpdeskRevoked: true }),
			).toBe(expected);
		},
	);
});
