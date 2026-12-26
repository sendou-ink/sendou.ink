import { beforeEach, describe, expect, test, vi } from "vitest";
import * as LFGPostFactory from "~/db/seed/factories/LFGPostFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Seasons from "~/features/mmr/core/Seasons";
import type { TierName } from "~/features/mmr/mmr-constants";
import type { TieredSkill } from "~/features/mmr/tiered.server";
import { viewerTimezoneAsyncLocalStorage } from "~/features/timezone/timezone-context.server";
import { readQuery, withNoUser } from "~/utils/Test";
import { LFG_PAGE } from "~/utils/urls";
import * as LFGRepository from "../LFGRepository.server";
import { LFG } from "../lfg-constants";
import { lfgSearchParams } from "../lfg-search-params";
import * as queries from "./lfg-queries";

const { skillsBySeason } = vi.hoisted(() => ({
	skillsBySeason: new Map<number, Record<number, TieredSkill>>(),
}));

// tiers derived from real skills depend on the whole season's distribution
vi.mock("~/features/mmr/tiered.server", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/features/mmr/tiered.server")>()),
	userSkills: async (season: number) => ({
		userSkills: skillsBySeason.get(season) ?? {},
	}),
}));

const users = UserFactory.pool();

const lfgPosts = (
	values: Partial<Parameters<typeof queries.lfgPosts>[0]> = {},
) =>
	readQuery(() =>
		queries.lfgPosts({
			...lfgSearchParams.parse(new URLSearchParams()),
			...values,
		}),
	);

// one post per author per type is all the database allows
const createPlayerPosts = async () => {
	for (const authorId of users.ids()) {
		await LFGPostFactory.create({ authorId, type: "PLAYER_FOR_TEAM" });
	}
};

// the board's order for a logged out visitor, whom the query is read as
const orderedPostIds = async () => {
	const { items } = await withNoUser(() =>
		LFGRepository.findBoardPage({
			filters: {
				type: null,
				weapons: [],
				plusTier: null,
				language: null,
				timezones: null,
				postIds: null,
			},
			page: 1,
			pageSize: 100,
			containingPostId: null,
		}),
	);

	return items.map((post) => post.id);
};

const postIds = (data: queries.LfgPostsData) =>
	data.posts.map((post) => post.id);

const latestSeason = () => Seasons.currentOrPrevious()!.nth;

const giveTier = (
	userId: number,
	tierName: TierName,
	{
		season = latestSeason(),
		approximate = false,
	}: { season?: number; approximate?: boolean } = {},
) => {
	skillsBySeason.set(season, {
		...skillsBySeason.get(season),
		[userId]: {
			ordinal: 0,
			tier: { name: tierName, isPlus: false },
			approximate,
		},
	});
};

describe("lfgPosts", () => {
	beforeEach(async () => {
		skillsBySeason.clear();
		await users.create(LFG.POSTS_PER_PAGE + 2);
	});

	test("slices the posts of the page asked for", async () => {
		await createPlayerPosts();
		const allIds = await orderedPostIds();

		const firstPage = await lfgPosts();
		const secondPage = await lfgPosts({ page: 2 });

		expect(firstPage.pagesCount).toBe(2);
		expect(postIds(firstPage)).toEqual(allIds.slice(0, LFG.POSTS_PER_PAGE));
		expect(postIds(secondPage)).toEqual(allIds.slice(LFG.POSTS_PER_PAGE));
	});

	test("serves the page containing the linked post", async () => {
		await createPlayerPosts();
		const linkedPostId = (await orderedPostIds())[LFG.POSTS_PER_PAGE];

		const data = await lfgPosts({ post: linkedPostId });

		expect(data.currentPage).toBe(2);
		expect(postIds(data)).toContain(linkedPostId);
	});

	test("falls back to the page param when the linked post is filtered out", async () => {
		await createPlayerPosts();
		const { id: coachPostId } = await LFGPostFactory.create({
			authorId: users.id(1),
			type: "COACH_FOR_TEAM",
		});

		const data = await lfgPosts({
			post: coachPostId,
			type: "PLAYER_FOR_TEAM",
			page: 2,
		});

		expect(data.currentPage).toBe(2);
		expect(postIds(data)).not.toContain(coachPostId);
	});

	test("falls back to the page param when the linked post does not exist", async () => {
		await createPlayerPosts();

		const data = await lfgPosts({ post: 999_999 });

		expect(data.currentPage).toBe(1);
	});

	test("redirects a page past the last to the last one, keeping the filters", async () => {
		await createPlayerPosts();

		const response = await lfgPosts({
			page: 9,
			type: "PLAYER_FOR_TEAM",
		}).catch((error) => error);

		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toBe(
			lfgSearchParams.href(LFG_PAGE, { page: 2, type: "PLAYER_FOR_TEAM" }),
		);
	});

	describe("tier filter", () => {
		test("shows a post whose author's tier is in the range and hides one outside it", async () => {
			giveTier(users.id(1), "GOLD");
			giveTier(users.id(2), "DIAMOND");
			const { id: goldPostId } = await LFGPostFactory.create({
				authorId: users.id(1),
				type: "PLAYER_FOR_TEAM",
			});
			const { id: diamondPostId } = await LFGPostFactory.create({
				authorId: users.id(2),
				type: "PLAYER_FOR_TEAM",
			});

			const data = await lfgPosts({
				minTier: "SILVER",
				maxTier: "PLATINUM",
			});

			expect(postIds(data)).toContain(goldPostId);
			expect(postIds(data)).not.toContain(diamondPostId);
		});

		test("excludes a post whose author has no tier", async () => {
			const { id: postId } = await LFGPostFactory.create({
				authorId: users.id(1),
				type: "PLAYER_FOR_TEAM",
			});

			const data = await lfgPosts({ minTier: "IRON" });

			expect(postIds(data)).not.toContain(postId);
		});

		test("matches the tier of a team member", async () => {
			giveTier(users.id(2), "DIAMOND");
			const team = await TeamFactory.create({
				memberUserIds: [users.id(1), users.id(2)],
			});
			const { id: postId } = await LFGPostFactory.create({
				authorId: users.id(1),
				type: "TEAM_FOR_PLAYER",
				teamId: team.id,
			});

			const data = await lfgPosts({ minTier: "GOLD" });

			expect(postIds(data)).toContain(postId);
		});

		test("ignores an approximate tier", async () => {
			giveTier(users.id(1), "DIAMOND", { approximate: true });
			const { id: postId } = await LFGPostFactory.create({
				authorId: users.id(1),
				type: "PLAYER_FOR_TEAM",
			});

			const data = await lfgPosts({ minTier: "GOLD" });

			expect(postIds(data)).not.toContain(postId);
		});

		test("matches a tier from the previous season only", async () => {
			giveTier(users.id(1), "DIAMOND", { season: latestSeason() - 1 });
			const { id: postId } = await LFGPostFactory.create({
				authorId: users.id(1),
				type: "PLAYER_FOR_TEAM",
			});

			const data = await lfgPosts({ minTier: "GOLD" });

			expect(postIds(data)).toContain(postId);
		});
	});

	describe("timezone filter", () => {
		const createPostsInTimezones = async () => {
			const [kiritimati, honolulu, tokyo] = await Promise.all(
				["Pacific/Kiritimati", "Pacific/Honolulu", "Asia/Tokyo"].map(
					(timezone, i) =>
						LFGPostFactory.create({
							authorId: users.id(i + 1),
							type: "PLAYER_FOR_TEAM",
							timezone,
						}),
				),
			);

			return {
				kiritimati: kiritimati.id,
				honolulu: honolulu.id,
				tokyo: tokyo.id,
			};
		};

		test("shows every post when the viewer's timezone is unknown", async () => {
			const posts = await createPostsInTimezones();

			const data = await lfgPosts({ timezone: 0 });

			expect(postIds(data)).toEqual(
				expect.arrayContaining(Object.values(posts)),
			);
		});

		test("compares local clock times across the date line", async () => {
			const posts = await createPostsInTimezones();

			const data = await viewerTimezoneAsyncLocalStorage.run(
				{ timezone: "Pacific/Honolulu" },
				() => lfgPosts({ timezone: 0 }),
			);

			expect(postIds(data).sort((a, b) => a - b)).toEqual(
				[posts.kiritimati, posts.honolulu].sort((a, b) => a - b),
			);
		});
	});
});

describe("lfgPostForm", () => {
	const authorId = () => users.id(1);

	const lfgPostForm = (postId: number | null) =>
		readQuery(() => queries.lfgPostForm(postId), { user: authorId() });

	beforeEach(async () => {
		await users.create(1, null, {
			matchProfile: { languages: ["en", "de"] },
		});
	});

	test("fills in the profile's languages for a new post", async () => {
		const data = await lfgPostForm(null);

		expect(data.languages).toEqual(["en", "de"]);
	});

	test("leaves the languages of a post saved without any empty", async () => {
		const post = await LFGPostFactory.create({
			authorId: authorId(),
			languages: null,
		});

		const data = await lfgPostForm(post.id);

		expect(data.languages).toBeNull();
	});
});
