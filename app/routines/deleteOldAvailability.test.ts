import { subMonths, subWeeks } from "date-fns";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as AvailabilityWeekFactory from "~/db/seed/factories/AvailabilityWeekFactory";
import * as TeamEventFactory from "~/db/seed/factories/TeamEventFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as AvailabilityRepository from "~/features/availability/AvailabilityRepository.server";
import { AVAILABILITY } from "~/features/availability/availability-constants";
import * as Availability from "~/features/availability/core/Availability";
import { DeleteOldAvailabilityRoutine } from "./deleteOldAvailability";

const users = UserFactory.pool();

const NOW = new Date("2026-08-24T09:00:00Z");

const seedWeekOf = (date: Date) =>
	AvailabilityWeekFactory.create({
		userId: users.id(1),
		weekStartsAt: Availability.weekStartsAt(date.toTemporalInstant(), "UTC"),
		timezone: "UTC",
	});

const remainingWeekStarts = async () =>
	(
		await AvailabilityRepository.findAllWeeksByUserIds({
			userIds: [users.id(1)],
			startsAt: Temporal.Instant.fromEpochMilliseconds(0),
			endsAt: Availability.weekStartsAt(NOW.toTemporalInstant(), "UTC").add({
				seconds: 1,
			}),
		})
	).map((week) => week.weekStartsAt);

describe("DeleteOldAvailabilityRoutine", () => {
	beforeEach(async () => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
		await users.create(1);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("deletes weeks that ended over the retention period ago, keeping the rest", async () => {
		const retentionAgo = subMonths(NOW, AVAILABILITY.RETENTION_MONTHS);
		const longGone = subWeeks(retentionAgo, 4);
		// the week the retention period reaches into still ends inside it
		const justInside = retentionAgo;

		await seedWeekOf(longGone);
		await seedWeekOf(justInside);
		await seedWeekOf(NOW);

		await DeleteOldAvailabilityRoutine.run();

		expect(await remainingWeekStarts()).toEqual([
			Availability.weekStartsAt(justInside.toTemporalInstant(), "UTC"),
			Availability.weekStartsAt(NOW.toTemporalInstant(), "UTC"),
		]);
	});

	test("deletes team events that ended over the retention period ago, keeping the rest", async () => {
		const team = await TeamFactory.create({ memberUserIds: [users.id(1)] });
		const retentionAgo = subMonths(NOW, AVAILABILITY.RETENTION_MONTHS);
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: users.id(1),
			startsAt: subWeeks(retentionAgo, 4).toTemporalInstant(),
			endsAt: subWeeks(retentionAgo, 4).toTemporalInstant().add({ hours: 1 }),
		});
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: users.id(1),
			startsAt: NOW.toTemporalInstant(),
			endsAt: NOW.toTemporalInstant().add({ hours: 1 }),
		});

		await DeleteOldAvailabilityRoutine.run();

		const remaining = await AvailabilityRepository.findTeamEventsByTeamId({
			teamId: team.id,
			startsAt: Temporal.Instant.fromEpochMilliseconds(0),
			endsAt: NOW.toTemporalInstant().add({ hours: 2 }),
		});

		expect(remaining).toHaveLength(1);
		expect(remaining[0].startsAt).toEqual(NOW.toTemporalInstant());
	});
});
