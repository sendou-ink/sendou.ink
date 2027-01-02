import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as SkillFactory from "~/db/seed/factories/SkillFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Seasons from "~/features/mmr/core/Seasons";
import { instantToDate } from "~/utils/dates";
import { NotifySeasonStartRoutine } from "./notifySeasonStart";

const users = UserFactory.pool();

const startedSeason = Seasons.list.at(-1)!;

const { mockNotify } = vi.hoisted(() => ({
	mockNotify: vi.fn(),
}));

vi.mock("~/features/notifications/core/notify.server", () => ({
	notify: mockNotify,
}));

describe("NotifySeasonStartRoutine", () => {
	beforeEach(async () => {
		vi.useFakeTimers();
		vi.setSystemTime(instantToDate(startedSeason.starts.add({ hours: 1 })));
		await users.create(2);
		mockNotify.mockClear();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("notifies the users who played a set last season, not those only seeded in it", async () => {
		await SkillFactory.create(
			{ userId: users.id(1), season: startedSeason.nth - 1 },
			{ matchesCount: 1 },
		);
		await SkillFactory.create({
			userId: users.id(2),
			season: startedSeason.nth - 1,
		});

		await NotifySeasonStartRoutine.run();

		expect(mockNotify).toHaveBeenCalledWith(
			expect.objectContaining({
				notification: {
					type: "SEASON_STARTED",
					meta: { seasonNth: startedSeason.nth },
				},
				userIds: [users.id(1)],
			}),
		);
	});
});
