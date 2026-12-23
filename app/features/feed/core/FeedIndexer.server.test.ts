import { addMinutes } from "date-fns";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { cache } from "~/utils/cache.server";
import * as FeedIndexer from "./FeedIndexer.server";

const NOW = new Date("2026-01-15T12:00:00Z");
const PLAYERS_PER_MATCH = FULL_GROUP_SIZE * 2;

const users = UserFactory.pool();

const setupConcludedMatch = (options: { confirmedAt?: Date } = {}) =>
	SQMatchFactory.create(
		{
			alphaUserIds: users.ids().slice(0, FULL_GROUP_SIZE),
			bravoUserIds: users.ids().slice(FULL_GROUP_SIZE),
		},
		{ isConcluded: true, ...options },
	);

describe("FeedIndexer.run", () => {
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(NOW);
		cache.clear();

		await users.create(PLAYERS_PER_MATCH);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("reindexes a match's players once", async () => {
		await setupConcludedMatch({ confirmedAt: addMinutes(NOW, -10) });

		expect(await FeedIndexer.run()).toEqual({ userCount: PLAYERS_PER_MATCH });

		vi.setSystemTime(addMinutes(NOW, 10));

		expect(await FeedIndexer.run()).toEqual({ userCount: 0 });
	});

	test("picks up a match confirmed after the previous run", async () => {
		expect(await FeedIndexer.run()).toEqual({ userCount: 0 });

		await setupConcludedMatch();
		vi.setSystemTime(addMinutes(NOW, 10));

		expect(await FeedIndexer.run()).toEqual({ userCount: PLAYERS_PER_MATCH });
	});
});
