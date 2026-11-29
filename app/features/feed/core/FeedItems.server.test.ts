import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as FeedEventFactory from "~/db/seed/factories/FeedEventFactory";
import * as FriendshipFactory from "~/db/seed/factories/FriendshipFactory";
import * as SkillFactory from "~/db/seed/factories/SkillFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import * as Seasons from "~/features/mmr/core/Seasons";
import { cache } from "~/utils/cache.server";
import { databaseTimestampNow } from "~/utils/dates";
import * as FeedItems from "./FeedItems.server";

const LATEST_SEASON = Seasons.list.at(-1)!;
const CURRENT_OR_PREVIOUS_SEASON = Seasons.currentOrPrevious()!;

const users = UserFactory.pool();
const viewerId = () => users.id(1);
const friendId = () => users.id(2);

const itemsOfType = async (type: FeedItems.FeedItem["type"]) => {
	const ctx = await FeedItems.contextFor({
		viewerId: viewerId(),
		mode: "REAL",
	});

	return (await FeedItems.buildAll(ctx)).filter((item) => item.type === type);
};

describe("FeedItems.buildAll", () => {
	beforeEach(async () => {
		cache.clear();
		await users.create(2);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe("SQ_STREAK", () => {
		beforeEach(async () => {
			await FriendshipFactory.create({
				userOneId: viewerId(),
				userTwoId: friendId(),
			});
			await FeedEventFactory.create({
				userId: friendId(),
				type: "SQ_STREAK",
				at: databaseTimestampNow() - 60,
				data: { streak: 5 },
			});
		});

		test.each([
			{
				why: "ranked",
				matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD,
				isShown: true,
			},
			{ why: "only seeded", matchesCount: 0, isShown: false },
		])(
			"shows the streaker's SP and tier only when they are ranked ($why)",
			async ({ matchesCount, isShown }) => {
				await SkillFactory.create(
					{ userId: friendId(), season: CURRENT_OR_PREVIOUS_SEASON.nth },
					{ matchesCount },
				);

				const [item] = await itemsOfType("SQ_STREAK");
				const data = item.data as { sp: number | null; tier: unknown };

				expect(data.sp !== null).toBe(isShown);
				expect(data.tier !== null).toBe(isShown);
			},
		);
	});

	describe("SQ_SEASON_ENDING", () => {
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date(LATEST_SEASON.ends.getTime() - 60 * 60 * 1000));
		});

		test.each([
			{ why: "played a set", matchesCount: 1, isShown: true },
			{ why: "only seeded", matchesCount: 0, isShown: false },
		])(
			"shows the season ending card only once the viewer has played a set ($why)",
			async ({ matchesCount, isShown }) => {
				await SkillFactory.create(
					{ userId: viewerId(), season: LATEST_SEASON.nth },
					{ matchesCount },
				);

				expect(await itemsOfType("SQ_SEASON_ENDING")).toHaveLength(
					isShown ? 1 : 0,
				);
			},
		);
	});
});
