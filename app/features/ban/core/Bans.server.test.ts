import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Bans from "./Bans.server";

const users = UserFactory.pool();
const staffId = () => users.id(1);
const userId = () => users.id(2);

const ban = (bannedUntil: Temporal.Instant | null = null) =>
	UserFactory.grant(userId(), {
		ban: { bannedUntil, bannedReason: null, bannedByUserId: staffId() },
	});

describe("Bans.isBanned", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("is false for a user who was never banned", async () => {
		await Bans.refresh();

		expect(Bans.isBanned(userId())).toBe(false);
	});

	test("is true for a ban without an end", async () => {
		await ban();
		await Bans.refresh();

		expect(Bans.isBanned(userId())).toBe(true);
	});

	test("is true for a timed ban still running", async () => {
		await ban(Temporal.Now.instant().add({ hours: 24 }));
		await Bans.refresh();

		expect(Bans.isBanned(userId())).toBe(true);
	});

	test("is false once a timed ban has lifted", async () => {
		await ban(Temporal.Now.instant().subtract({ hours: 24 }));
		await Bans.refresh();

		expect(Bans.isBanned(userId())).toBe(false);
	});
});

describe("Bans.isBannedByStaff", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("is false for a user who was never banned", async () => {
		await Bans.refresh();

		expect(Bans.isBannedByStaff(userId())).toBe(false);
	});

	test("is true for a ban staff gave", async () => {
		await ban();
		await Bans.refresh();

		expect(Bans.isBannedByStaff(userId())).toBe(true);
	});

	test("is false for an automatic ban", async () => {
		await UserFactory.grant(userId(), {
			ban: { bannedUntil: null, bannedReason: null, bannedByUserId: null },
		});
		await Bans.refresh();

		expect(Bans.isBannedByStaff(userId())).toBe(false);
	});

	test("is false once a timed ban staff gave has lifted", async () => {
		await ban(Temporal.Now.instant().subtract({ hours: 24 }));
		await Bans.refresh();

		expect(Bans.isBannedByStaff(userId())).toBe(false);
	});
});

describe("Bans.refresh", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("picks up a ban made since the last refresh", async () => {
		await Bans.refresh();
		await ban();

		expect(Bans.isBanned(userId())).toBe(false);

		await Bans.refresh();

		expect(Bans.isBanned(userId())).toBe(true);
	});
});
