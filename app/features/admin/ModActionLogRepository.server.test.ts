import { beforeEach, describe, expect, test } from "vitest";
import * as ModActionLogFactory from "~/db/seed/factories/ModActionLogFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { daysAgo } from "~/utils/dates";
import * as ModActionLogRepository from "./ModActionLogRepository.server";

const users = UserFactory.pool();
const moderatorId = () => users.id(1);
const targetId = () => users.id(2);

const logBan = (createdAt: Temporal.Instant) =>
	ModActionLogFactory.create(
		{
			actorUserId: moderatorId(),
			entry: {
				type: "BAN_USER",
				targetUserId: targetId(),
				metadata: { reason: "Griefing", expiresAt: null },
			},
		},
		{ createdAt },
	);

describe("ModActionLogRepository.findByPeriod", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("returns the period's entries newest first with moderator and target", async () => {
		await logBan(daysAgo(2));
		await logBan(daysAgo(1));
		await logBan(daysAgo(40));

		const entries = await ModActionLogRepository.findByPeriod({
			period: { start: daysAgo(30), end: null },
			limit: 10,
			offset: 0,
		});

		expect(entries).toHaveLength(2);
		expect(entries[0].createdAt.epochMilliseconds).toBeGreaterThan(
			entries[1].createdAt.epochMilliseconds,
		);
		expect(entries[0]).toMatchObject({
			type: "BAN_USER",
			actor: { id: moderatorId() },
			target: { id: targetId() },
			metadata: { reason: "Griefing", expiresAt: null },
		});
	});

	test("leaves out entries at or after the period's end", async () => {
		const end = daysAgo(5);
		await logBan(daysAgo(6));
		await logBan(end);

		expect(
			await ModActionLogRepository.countByPeriod({
				start: daysAgo(30),
				end,
			}),
		).toBe(1);
	});

	test("pages with limit and offset", async () => {
		for (let day = 1; day <= 3; day++) {
			await logBan(daysAgo(day));
		}

		const secondPage = await ModActionLogRepository.findByPeriod({
			period: { start: daysAgo(30), end: null },
			limit: 2,
			offset: 2,
		});

		expect(secondPage).toHaveLength(1);
	});
});

describe("ModActionLogRepository.findEarliestCreatedAt", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("returns null without entries", async () => {
		expect(await ModActionLogRepository.findEarliestCreatedAt()).toBe(null);
	});

	test("returns when the oldest entry was logged", async () => {
		const oldest = Temporal.Instant.from("2025-01-01T00:00:00Z");
		await logBan(daysAgo(1));
		await logBan(oldest);

		expect(await ModActionLogRepository.findEarliestCreatedAt()).toEqual(
			oldest,
		);
	});
});
