import { describe, expect, test } from "vitest";
import * as SkillFactory from "~/db/seed/factories/SkillFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import * as Seasons from "~/features/mmr/core/Seasons";
import { USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN } from "~/features/mmr/mmr-constants";
import { cache } from "~/utils/cache.server";
import { wrappedLoader } from "~/utils/Test";
import { loader } from "./user.$identifier";
import { loader as idsLoader } from "./user.$identifier.ids";

const users = UserFactory.pool();
const seededUserId = () => users.id(1);
const rankedUserIds = () => users.ids().slice(1);

const userLoader = wrappedLoader<Response>({ loader });
const userIdsLoader = wrappedLoader<Response>({ loader: idsLoader });

describe("GET /api/user/:identifier", () => {
	test("returns a user", async () => {
		const user = await UserFactory.create();

		const response = await userLoader({
			params: { identifier: String(user.id) },
		});

		expect((await response.json()).id).toBe(user.id);
	});

	test("gives a current rank only to users ranked in the season, not to those only seeded in it", async () => {
		cache.clear();
		const season = Seasons.currentOrPrevious(new Date())!.nth;
		await users.create(USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN + 1);
		await SkillFactory.createMany(
			USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN,
			(i) => ({ userId: rankedUserIds()[i], season, mu: 50 - i * 0.1 }),
			{ matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD },
		);
		await SkillFactory.create({ userId: seededUserId(), season, mu: 60 });

		const currentRankOf = async (userId: number) =>
			(
				await (
					await userLoader({ params: { identifier: String(userId) } })
				).json()
			).currentRank;

		expect(await currentRankOf(rankedUserIds()[0])).not.toBeNull();
		expect(await currentRankOf(seededUserId())).toBeNull();
	});

	test("404s for a placeholder player", async () => {
		const placeholder = await UserFactory.createPlaceholder();

		await expect(
			userLoader({ params: { identifier: String(placeholder.id) } }),
		).rejects.toThrow("Response thrown with status code: 404");
	});
});

describe("GET /api/user/:identifier/ids", () => {
	test("404s for a placeholder player", async () => {
		const placeholder = await UserFactory.createPlaceholder();

		await expect(
			userIdsLoader({ params: { identifier: String(placeholder.id) } }),
		).rejects.toThrow("Response thrown with status code: 404");
	});
});
