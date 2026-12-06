import { describe, expect, test } from "vitest";
import { PRESENCE } from "../presence-constants";
import * as Presence from "./Presence";

const NOW = 1_800_000_000_000;
const MINUTE = 60 * 1000;

const connected = (
	overrides: Partial<Presence.PresenceState> = {},
): Presence.PresenceState => ({
	connectionCount: 1,
	lastActivityAt: NOW,
	offlineAt: null,
	choice: "ONLINE",
	...overrides,
});

const closed = (
	closedAgoMs: number,
	overrides: Partial<Presence.PresenceState> = {},
): Presence.PresenceState =>
	connected({
		connectionCount: 0,
		offlineAt: Presence.offlineAtAfterClose(NOW - closedAgoMs),
		...overrides,
	});

describe("Presence.effectiveStatus", () => {
	test.each([
		{ why: "online and active", state: connected(), expected: "ONLINE" },
		{
			why: "online, inactive just under the idle threshold",
			state: connected({
				lastActivityAt: NOW - PRESENCE.IDLE_AFTER_MS + 1,
			}),
			expected: "ONLINE",
		},
		{
			why: "online, inactive for the idle threshold",
			state: connected({ lastActivityAt: NOW - PRESENCE.IDLE_AFTER_MS }),
			expected: "IDLE",
		},
		{
			why: "online with several tabs open",
			state: connected({ connectionCount: 3 }),
			expected: "ONLINE",
		},
		{
			why: "free to play and active",
			state: connected({ choice: "FREE_TO_PLAY" }),
			expected: "FREE_TO_PLAY",
		},
		{
			why: "free to play never goes idle",
			state: connected({
				choice: "FREE_TO_PLAY",
				lastActivityAt: NOW - 120 * MINUTE,
			}),
			expected: "FREE_TO_PLAY",
		},
		{
			why: "invisible and active",
			state: connected({ choice: "INVISIBLE" }),
			expected: "OFFLINE",
		},
		{
			why: "invisible and inactive",
			state: connected({
				choice: "INVISIBLE",
				lastActivityAt: NOW - 120 * MINUTE,
			}),
			expected: "OFFLINE",
		},
		{
			why: "online, site closed within the grace period",
			state: closed(PRESENCE.OFFLINE_GRACE_MS - 1),
			expected: "ONLINE",
		},
		{
			why: "online and inactive, site closed within the grace period",
			state: closed(PRESENCE.OFFLINE_GRACE_MS - 1, {
				lastActivityAt: NOW - PRESENCE.IDLE_AFTER_MS,
			}),
			expected: "IDLE",
		},
		{
			why: "free to play, site closed within the grace period",
			state: closed(PRESENCE.OFFLINE_GRACE_MS - 1, {
				choice: "FREE_TO_PLAY",
			}),
			expected: "FREE_TO_PLAY",
		},
		{
			why: "online, site closed for the grace period",
			state: closed(PRESENCE.OFFLINE_GRACE_MS),
			expected: "OFFLINE",
		},
		{
			why: "free to play, site closed for the grace period",
			state: closed(PRESENCE.OFFLINE_GRACE_MS, { choice: "FREE_TO_PLAY" }),
			expected: "OFFLINE",
		},
		{
			why: "no connection and no grace period",
			state: connected({ connectionCount: 0 }),
			expected: "OFFLINE",
		},
	])("$why: $expected", ({ state, expected }) => {
		expect(Presence.effectiveStatus(state, NOW)).toBe(expected);
	});
});

describe("Presence.isPresent", () => {
	test.each([
		{ why: "a connection is open", state: connected(), expected: true },
		{
			why: "invisible with a connection open",
			state: connected({ choice: "INVISIBLE" }),
			expected: true,
		},
		{
			why: "closed within the grace period",
			state: closed(PRESENCE.OFFLINE_GRACE_MS - 1),
			expected: true,
		},
		{
			why: "closed for the grace period",
			state: closed(PRESENCE.OFFLINE_GRACE_MS),
			expected: false,
		},
	])("$why: $expected", ({ state, expected }) => {
		expect(Presence.isPresent(state, NOW)).toBe(expected);
	});
});

describe("Presence.offlineAtAfterClose", () => {
	test("is the grace period after the close", () => {
		expect(Presence.offlineAtAfterClose(NOW)).toBe(
			NOW + PRESENCE.OFFLINE_GRACE_MS,
		);
	});
});
