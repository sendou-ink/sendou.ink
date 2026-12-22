import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import * as v from "valibot";
import { getUser } from "~/features/auth/core/user.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import type {
	MainWeaponId,
	RankedModeShort,
} from "~/modules/in-game-lists/types";
import type { weaponCategories } from "~/modules/in-game-lists/weapon-ids";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { notFound } from "~/utils/remix.server";
import {
	cachedFullUserLeaderboard,
	cachedTeamLeaderboard,
	filterByWeaponCategory,
	ownEntryPeek,
	shownUserLeaderboard,
} from "../core/leaderboards.server";
import {
	LEADERBOARDS_CACHE_CONTROL,
	WEAPON_LEADERBOARD_MAX_SIZE,
} from "../leaderboards-constants";
import {
	type leaderboardsSearchParams,
	leaderboardsSearchParamsSchema,
} from "../leaderboards-search-params";

export type LeaderboardData = Awaited<ReturnType<typeof leaderboard>>;

type LeaderboardsSearchParams = SearchParamsValues<
	typeof leaderboardsSearchParams.shape
>;

/**
 * The leaderboard of `/leaderboards` the search params pick, only the one of its kind (users, teams or X Battle)
 * set, with the season it is of (the current or last one by default).
 */
export const leaderboard = query(
	async (searchParams: LeaderboardsSearchParams) => {
		"use server";

		const { type, season } = parseSearchParams(searchParams);

		const data = {
			userLeaderboard: type.startsWith("USER")
				? await userLeaderboardOfType({ type, season })
				: null,
			teamLeaderboard:
				type === "TEAM" || type === "TEAM-ALL"
					? await cachedTeamLeaderboard({
							season,
							onlyOneEntryPerUser: type !== "TEAM-ALL",
						})
					: null,
			xpLeaderboard: type.startsWith("XP")
				? await xpLeaderboardOfType(type)
				: null,
			season,
		};

		// the others have to show a team just skipped by staff, or a player just unlinked from their user
		if (!data.userLeaderboard) return data;

		return respond(data, {
			headers: { "Cache-Control": LEADERBOARDS_CACHE_CONTROL },
		});
	},
	"leaderboard",
);

/** The viewer's entry on the user leaderboard, `null` when logged out, not on it or shown on the page anyway. */
export const ownLeaderboardEntry = query(
	async (searchParams: LeaderboardsSearchParams) => {
		"use server";

		const { type, season } = parseSearchParams(searchParams);

		const user = getUser();
		if (!user || type !== "USER") return null;

		return ownEntryPeek({
			leaderboard: await cachedFullUserLeaderboard(season),
			season,
			userId: user.id,
		});
	},
	"ownLeaderboardEntry",
);

function parseSearchParams(searchParams: LeaderboardsSearchParams) {
	const parsed = v.safeParse(leaderboardsSearchParamsSchema, searchParams);
	if (!parsed.success) notFound();

	return {
		type: parsed.output.type,
		season:
			Seasons.allStarted().find((nth) => nth === parsed.output.season) ??
			Seasons.currentOrPrevious()!.nth,
	};
}

async function userLeaderboardOfType({
	type,
	season,
}: {
	type: LeaderboardsSearchParams["type"];
	season: number;
}) {
	const fullLeaderboard = await cachedFullUserLeaderboard(season);

	if (type === "USER") return shownUserLeaderboard(fullLeaderboard);

	return filterByWeaponCategory(
		fullLeaderboard,
		type.split("-")[1] as (typeof weaponCategories)[number]["name"],
	).slice(0, WEAPON_LEADERBOARD_MAX_SIZE);
}

function xpLeaderboardOfType(type: LeaderboardsSearchParams["type"]) {
	if (type.startsWith("XP-MODE")) {
		return LeaderboardRepository.findModeXPLeaderboard(
			type.split("-")[2] as RankedModeShort,
		);
	}

	if (type.startsWith("XP-WEAPON")) {
		return LeaderboardRepository.findWeaponXPLeaderboard(
			Number(type.split("-")[2]) as MainWeaponId,
		);
	}

	return LeaderboardRepository.findAllXPLeaderboard();
}
