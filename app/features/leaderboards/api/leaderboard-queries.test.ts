import { beforeEach, describe, expect, test, vi } from "vitest";
import * as SkillFactory from "~/db/seed/factories/SkillFactory";
import * as TeamSkillFactory from "~/db/seed/factories/TeamSkillFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as Seasons from "~/features/mmr/core/Seasons";
import { userIdsToIdentifier } from "~/features/mmr/mmr-utils";
import { readQuery } from "~/utils/Test";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "../leaderboards-constants";
import * as queries from "./leaderboard-queries";

// a leaderboard showing only the first, so that the second has an entry of their own without 500 above them
vi.mock("../leaderboards-constants", async (importOriginal) => ({
	...(await importOriginal<typeof import("../leaderboards-constants")>()),
	DEFAULT_LEADERBOARD_MAX_SIZE: 1,
}));

const SEASON = Seasons.currentOrPrevious()!.nth;

const users = UserFactory.pool();
const skippedUserId = () => users.id(1);
const firstUserId = () => users.id(1);
const secondUserId = () => users.id(2);

/** Marks a user as skipping the plus server for the given season. */
const skipPlusForSeason = (userId: number, seasonNth: number) =>
	// the app only ever reads the column; the one thing that sets it is
	// `scripts/skip-plus.ts`, itself a raw update with no repository function behind it
	// biome-ignore lint/plugin: no production write reaches the column
	db
		.updateTable("User")
		.set({ plusSkippedForSeasonNth: seasonNth })
		.where("User.id", "=", userId)
		.execute();

beforeEach(async () => {
	await users.create(2);
	await SkillFactory.createMany(
		2,
		(index) => ({
			userId: users.id(index + 1),
			season: SEASON,
			mu: 2 - index,
		}),
		{ matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD },
	);
});

describe("leaderboard", () => {
	beforeEach(async () => {
		await skipPlusForSeason(skippedUserId(), SEASON);
	});

	test("does not expose which players skipped plus server admission", async () => {
		const data = await readQuery(() =>
			queries.leaderboard({ type: "USER", season: null }),
		);

		const skippedEntry = data.userLeaderboard?.find(
			(entry) => entry.id === skippedUserId(),
		);

		expect(skippedEntry).toBeDefined();
		expect(skippedEntry).not.toHaveProperty("plusSkippedForSeasonNth");
	});

	test("leaves out of a team what the table doesn't show", async () => {
		await users.create(4);
		const identifier = userIdsToIdentifier(users.ids());
		await TeamSkillFactory.create({
			identifier,
			season: SEASON,
			matchesCount: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD,
		});

		const { teamLeaderboard } = await readQuery(() =>
			queries.leaderboard({ type: "TEAM-ALL", season: null }),
		);

		expect(teamLeaderboard).toHaveLength(1);
		const [entry] = teamLeaderboard!;
		expect(entry).toMatchObject({ identifier, entryId: expect.any(Number) });
		expect(entry).not.toHaveProperty("ordinal");
		expect(entry.members).toHaveLength(4);
		for (const member of entry.members) {
			expect(member).not.toHaveProperty("avatar");
		}
	});
});

describe("ownLeaderboardEntry", () => {
	const ownEntry = (user: number | undefined) =>
		readQuery(() => queries.ownLeaderboardEntry(null), { user });

	test("returns the entry of a viewer below the shown ones", async () => {
		const data = await ownEntry(secondUserId());

		expect(data?.entry.id).toBe(secondUserId());
		expect(data?.entry.placementRank).toBe(2);
	});

	test("returns null for a viewer whose entry is shown", async () => {
		expect(await ownEntry(firstUserId())).toBeNull();
	});

	test("returns null when logged out", async () => {
		expect(await ownEntry(undefined)).toBeNull();
	});

	test("answers a season that is not a number with a 404", async () => {
		await expect(
			readQuery(() => queries.ownLeaderboardEntry("1" as never)),
		).rejects.toMatchObject({ status: 404 });
	});
});
