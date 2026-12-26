import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import * as R from "remeda";
import * as v from "valibot";
import { getUser } from "~/features/auth/core/user.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import type {
	MainWeaponId,
	RankedModeShort,
} from "~/modules/in-game-lists/types";
import type { weaponCategories } from "~/modules/in-game-lists/weapon-ids";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { notFound } from "~/utils/http-errors.server";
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
import { shownSeason } from "../leaderboards-utils";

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
					? await teamLeaderboardOfType({ type, season })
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
	async (pickedSeason: LeaderboardsSearchParams["season"]) => {
		"use server";

		const { season } = parseSearchParams({
			type: "USER",
			season: pickedSeason,
		});

		const user = getUser();
		if (!user) return null;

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
		season: shownSeason(parsed.output.season),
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

/** Without what the table doesn't show: the avatars alone are a tenth of the page. */
async function teamLeaderboardOfType({
	type,
	season,
}: {
	type: "TEAM" | "TEAM-ALL";
	season: number;
}) {
	const entries = await cachedTeamLeaderboard({
		season,
		onlyOneEntryPerUser: type === "TEAM",
	});

	return entries.map((entry) => ({
		...R.omit(entry, ["ordinal"]),
		members: entry.members.map((member) => R.omit(member, ["avatar"])),
	}));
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
