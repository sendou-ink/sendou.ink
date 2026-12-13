import { add } from "date-fns";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { clearAllTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import {
	NotifyCheckInStartRoutine,
	resetCheckInsNotifiedUntil,
} from "./notifyCheckInStart";

const users = UserFactory.pool();

const { mockNotify } = vi.hoisted(() => ({
	mockNotify: vi.fn(),
}));

vi.mock("~/features/notifications/core/notify.server", () => ({
	notify: mockNotify,
}));

describe("NotifyCheckInStartRoutine", () => {
	beforeEach(async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2025-01-15T12:00:00Z"));
		clearAllTournamentDataCache();
		resetCheckInsNotifiedUntil();
		await users.create(2);
		mockNotify.mockClear();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("sends notification for tournament starting exactly 1 hour from now", async () => {
		const now = new Date();
		const oneHourFromNow = add(now, { hours: 1 });

		await TournamentFactory.create({
			name: "Tournament 1 Hour Away",
			authorId: users.id(1),
			startTimes: [dateToDatabaseTimestamp(oneHourFromNow)],
		});

		await NotifyCheckInStartRoutine.run();

		expect(mockNotify).toHaveBeenCalledTimes(1);
		expect(mockNotify).toHaveBeenCalledWith(
			expect.objectContaining({
				notification: expect.objectContaining({
					type: "TO_CHECK_IN_OPENED",
					meta: expect.objectContaining({
						tournamentName: "Tournament 1 Hour Away",
					}),
				}),
			}),
		);
	});

	test("sends notification when the run starts late within its slot", async () => {
		await TournamentFactory.create({
			name: "Late Run",
			authorId: users.id(1),
			startTimes: [dateToDatabaseTimestamp(new Date("2025-01-15T13:00:00Z"))],
		});
		vi.setSystemTime(new Date("2025-01-15T12:01:30Z"));

		await NotifyCheckInStartRoutine.run();

		expect(mockNotify).toHaveBeenCalledTimes(1);
	});

	test("does not notify again when the routine runs twice in the same slot", async () => {
		await TournamentFactory.create({
			name: "Repeat Run",
			authorId: users.id(1),
			startTimes: [dateToDatabaseTimestamp(new Date("2025-01-15T13:00:00Z"))],
		});

		await NotifyCheckInStartRoutine.run();
		vi.setSystemTime(new Date("2025-01-15T12:01:59Z"));
		await NotifyCheckInStartRoutine.run();

		expect(mockNotify).toHaveBeenCalledTimes(1);
	});

	test("catches up on the slot a late run skipped", async () => {
		await NotifyCheckInStartRoutine.run();
		await TournamentFactory.create({
			name: "Skipped Slot",
			authorId: users.id(1),
			startTimes: [dateToDatabaseTimestamp(new Date("2025-01-15T13:02:00Z"))],
		});
		vi.setSystemTime(new Date("2025-01-15T12:04:10Z"));

		await NotifyCheckInStartRoutine.run();

		expect(mockNotify).toHaveBeenCalledTimes(1);
	});

	test.each([
		{
			why: "check-in opened before the slot",
			startsAt: "2025-01-15T12:58:00Z",
		},
		{ why: "check-in opened earlier", startsAt: "2025-01-15T12:30:00Z" },
		{ why: "check-in opens after the run", startsAt: "2025-01-15T13:01:00Z" },
		{ why: "starting now", startsAt: "2025-01-15T12:00:00Z" },
	])("does NOT send notification ($why)", async ({ startsAt }) => {
		await TournamentFactory.create({
			name: "Out Of Window",
			authorId: users.id(1),
			startTimes: [dateToDatabaseTimestamp(new Date(startsAt))],
		});

		await NotifyCheckInStartRoutine.run();

		expect(mockNotify).not.toHaveBeenCalled();
	});

	test("sends notifications for multiple tournaments in the time window", async () => {
		await TournamentFactory.create({
			name: "Tournament A",
			authorId: users.id(1),
			startTimes: [dateToDatabaseTimestamp(new Date("2025-01-15T12:59:00Z"))],
		});

		await TournamentFactory.create({
			name: "Tournament B",
			authorId: users.id(2),
			startTimes: [dateToDatabaseTimestamp(new Date("2025-01-15T13:00:00Z"))],
		});

		await NotifyCheckInStartRoutine.run();

		expect(mockNotify).toHaveBeenCalledTimes(2);

		const tournamentNames = mockNotify.mock.calls.map(
			(call) => call[0].notification.meta.tournamentName,
		);
		expect(tournamentNames).toContain("Tournament A");
		expect(tournamentNames).toContain("Tournament B");
	});
});
