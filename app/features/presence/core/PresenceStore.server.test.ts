import { beforeEach, describe, expect, test } from "vitest";
import { PRESENCE } from "../presence-constants";
import * as PresenceStore from "./PresenceStore.server";

const NOW = 1_800_000_000_000;
const USER_ID = 1;
const OTHER_USER_ID = 2;

beforeEach(() => {
	PresenceStore.clear();
});

describe("PresenceStore.connect", () => {
	test.each([
		{ choice: "ONLINE", expected: "ONLINE" },
		{ choice: "FREE_TO_PLAY", expected: "FREE_TO_PLAY" },
	] as const)(
		"reports $choice coming online as $expected",
		({ choice, expected }) => {
			expect(PresenceStore.connect(USER_ID, choice, NOW)).toEqual({
				userId: USER_ID,
				status: expected,
			});
		},
	);

	test("reports nothing for another tab of a user already online", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);

		expect(PresenceStore.connect(USER_ID, "ONLINE", NOW + 1000)).toBeNull();
	});

	test("reports a choice changed since the last connection opened", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);

		expect(PresenceStore.connect(USER_ID, "FREE_TO_PLAY", NOW)).toEqual({
			userId: USER_ID,
			status: "FREE_TO_PLAY",
		});
	});

	test("keeps an idle user idle when another tab opens", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		const later = NOW + PRESENCE.IDLE_AFTER_MS;
		PresenceStore.sweep(later);

		expect(PresenceStore.connect(USER_ID, "ONLINE", later)).toBeNull();
	});
});

describe("PresenceStore.disconnect", () => {
	test("keeps the user present while another tab is open", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		PresenceStore.connect(USER_ID, "ONLINE", NOW);

		expect(PresenceStore.disconnect(USER_ID, NOW)).toBeNull();
		expect(PresenceStore.sweep(NOW + PRESENCE.OFFLINE_GRACE_MS * 2)).toEqual(
			[],
		);
	});

	test("takes the user offline once the grace period after the last tab closed ends", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);

		expect(PresenceStore.disconnect(USER_ID, NOW)).toBeNull();
		expect(PresenceStore.sweep(NOW + PRESENCE.OFFLINE_GRACE_MS - 1)).toEqual(
			[],
		);
		expect(PresenceStore.sweep(NOW + PRESENCE.OFFLINE_GRACE_MS)).toEqual([
			{ userId: USER_ID, status: "OFFLINE" },
		]);
	});

	test("keeps the user online when they reconnect within the grace period", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		PresenceStore.disconnect(USER_ID, NOW);

		expect(PresenceStore.connect(USER_ID, "ONLINE", NOW + 1000)).toBeNull();
		expect(PresenceStore.sweep(NOW + PRESENCE.OFFLINE_GRACE_MS)).toEqual([]);
	});

	test("ignores a user with no connection", () => {
		expect(PresenceStore.disconnect(USER_ID, NOW)).toBeNull();
	});
});

describe("PresenceStore.recordActivity", () => {
	test("brings an idle user back online", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		const later = NOW + PRESENCE.IDLE_AFTER_MS;
		PresenceStore.sweep(later);

		expect(PresenceStore.recordActivity(USER_ID, later)).toEqual({
			userId: USER_ID,
			status: "ONLINE",
		});
	});

	test("pushes back going idle", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		PresenceStore.recordActivity(USER_ID, NOW + 5 * 60 * 1000);

		expect(PresenceStore.sweep(NOW + PRESENCE.IDLE_AFTER_MS)).toEqual([]);
	});

	test("ignores a user with no connection", () => {
		expect(PresenceStore.recordActivity(USER_ID, NOW)).toBeNull();
		expect(PresenceStore.connect(USER_ID, "ONLINE", NOW)).toEqual({
			userId: USER_ID,
			status: "ONLINE",
		});
	});
});

describe("PresenceStore.setChoice", () => {
	test.each([
		{ from: "ONLINE", to: "FREE_TO_PLAY", expected: "FREE_TO_PLAY" },
		{ from: "FREE_TO_PLAY", to: "ONLINE", expected: "ONLINE" },
	] as const)(
		"reports $from changed to $to as $expected",
		({ from, to, expected }) => {
			PresenceStore.connect(USER_ID, from, NOW);

			expect(PresenceStore.setChoice(USER_ID, to, NOW)).toEqual({
				userId: USER_ID,
				status: expected,
			});
		},
	);

	test("reports nothing when the choice stays the same", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);

		expect(PresenceStore.setChoice(USER_ID, "ONLINE", NOW)).toBeNull();
	});

	test("counts as activity, so an idle user picking Online is online again", () => {
		PresenceStore.connect(USER_ID, "FREE_TO_PLAY", NOW);
		const later = NOW + PRESENCE.IDLE_AFTER_MS;

		expect(PresenceStore.setChoice(USER_ID, "ONLINE", later)).toEqual({
			userId: USER_ID,
			status: "ONLINE",
		});
	});

	test("ignores a user without a connection", () => {
		expect(PresenceStore.setChoice(USER_ID, "FREE_TO_PLAY", NOW)).toBeNull();
		expect(PresenceStore.ownPresenceOf(USER_ID)).toBeNull();
	});

	test("keeps the choice for the user's own eyes", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		PresenceStore.setChoice(USER_ID, "FREE_TO_PLAY", NOW);

		expect(PresenceStore.ownPresenceOf(USER_ID)).toEqual({
			status: "FREE_TO_PLAY",
			choice: "FREE_TO_PLAY",
		});
	});
});

describe("PresenceStore.sweep", () => {
	test("reports only the users whose status changed", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		PresenceStore.connect(OTHER_USER_ID, "FREE_TO_PLAY", NOW);

		expect(PresenceStore.sweep(NOW + PRESENCE.IDLE_AFTER_MS)).toEqual([
			{ userId: USER_ID, status: "IDLE" },
		]);
		expect(PresenceStore.sweep(NOW + PRESENCE.IDLE_AFTER_MS * 2)).toEqual([]);
	});

	test("forgets a user who went offline, so coming back starts afresh", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		PresenceStore.disconnect(USER_ID, NOW);
		PresenceStore.sweep(NOW + PRESENCE.OFFLINE_GRACE_MS);

		const later = NOW + PRESENCE.IDLE_AFTER_MS * 2;
		expect(PresenceStore.recordActivity(USER_ID, later)).toBeNull();
		expect(PresenceStore.connect(USER_ID, "ONLINE", later)).toEqual({
			userId: USER_ID,
			status: "ONLINE",
		});
	});
});

describe("PresenceStore.statusOf", () => {
	test.each([
		{ why: "online", choice: "ONLINE", expected: "ONLINE" },
		{ why: "free to play", choice: "FREE_TO_PLAY", expected: "FREE_TO_PLAY" },
	] as const)("tells an $why user's status", ({ choice, expected }) => {
		PresenceStore.connect(USER_ID, choice, NOW);

		expect(PresenceStore.statusOf(USER_ID)).toBe(expected);
	});

	test("tells an unknown user as offline", () => {
		expect(PresenceStore.statusOf(USER_ID)).toBe("OFFLINE");
	});
});

describe("PresenceStore.ownPresenceOf", () => {
	test("tells an idle user their choice next to the status others see", () => {
		PresenceStore.connect(USER_ID, "ONLINE", NOW);
		PresenceStore.sweep(NOW + PRESENCE.IDLE_AFTER_MS);

		expect(PresenceStore.ownPresenceOf(USER_ID)).toEqual({
			status: "IDLE",
			choice: "ONLINE",
		});
	});

	test("is null for a user without the site open", () => {
		expect(PresenceStore.ownPresenceOf(USER_ID)).toBeNull();
	});
});

describe("PresenceStore.setStreaming", () => {
	test("reports a user without the site open going live and ending", () => {
		expect(PresenceStore.setStreaming([USER_ID], NOW)).toEqual([
			{ userId: USER_ID, status: "STREAMING" },
		]);
		expect(PresenceStore.statusOf(USER_ID)).toBe("STREAMING");

		expect(PresenceStore.setStreaming([], NOW)).toEqual([
			{ userId: USER_ID, status: "OFFLINE" },
		]);
		expect(PresenceStore.statusOf(USER_ID)).toBe("OFFLINE");
	});

	test("reports a user with the site open going back to their choice when the stream ends", () => {
		PresenceStore.connect(USER_ID, "FREE_TO_PLAY", NOW);
		PresenceStore.setStreaming([USER_ID], NOW);

		expect(PresenceStore.setStreaming([], NOW)).toEqual([
			{ userId: USER_ID, status: "FREE_TO_PLAY" },
		]);
	});

	test("reports nothing for users still live or still not live", () => {
		PresenceStore.connect(OTHER_USER_ID, "ONLINE", NOW);
		PresenceStore.setStreaming([USER_ID], NOW);

		expect(PresenceStore.setStreaming([USER_ID], NOW)).toEqual([]);
	});

	test("keeps a live user streaming through opening and closing the site", () => {
		PresenceStore.setStreaming([USER_ID], NOW);

		expect(PresenceStore.connect(USER_ID, "ONLINE", NOW)).toBeNull();
		expect(PresenceStore.disconnect(USER_ID, NOW)).toBeNull();
		expect(PresenceStore.sweep(NOW + PRESENCE.OFFLINE_GRACE_MS)).toEqual([]);
		expect(PresenceStore.statusOf(USER_ID)).toBe("STREAMING");
	});

	test("shows a live user's own status as streaming, keeping their choice", () => {
		PresenceStore.connect(USER_ID, "FREE_TO_PLAY", NOW);
		PresenceStore.setStreaming([USER_ID], NOW);

		expect(PresenceStore.ownPresenceOf(USER_ID)).toEqual({
			status: "STREAMING",
			choice: "FREE_TO_PLAY",
		});
	});
});
