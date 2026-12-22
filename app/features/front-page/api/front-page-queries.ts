import cachified from "@epic-web/cachified";
import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import { hoursToMilliseconds } from "date-fns";
import type { Tables } from "~/db/tables";
import { getUser } from "~/features/auth/core/user.server";
import * as Changelog from "~/features/front-page/core/Changelog.server";
import { cachedFullUserLeaderboard } from "~/features/leaderboards/core/leaderboards.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as SplatoonRotationRepository from "~/features/splatoon-rotations/SplatoonRotationRepository.server";
import { cache, ttl } from "~/utils/cache.server";
import { databaseTimestampNow } from "~/utils/dates";
import type { NoArgsQueryData } from "~/utils/types";
import { avatarUrl, teamPage, userPage } from "~/utils/urls";
import * as ShowcaseTournaments from "../core/ShowcaseTournaments.server";
import { FRONT_PAGE_CACHE_CONTROL } from "../front-page-constants";

// xxx: the cached answers outlive a deploy: the URL of a call is only its function id and arguments, so after a deploy a browser feeds an older build's answer (possibly of another shape) to the new code until it expires

export type SplatoonRotationsData = NoArgsQueryData<typeof splatoonRotations>;

/** The upcoming tournaments the front page showcases and the recent results. */
export const showcaseTournaments = query(async () => {
	"use server";

	return respond(await ShowcaseTournaments.frontPageTournaments(), {
		headers: { "Cache-Control": FRONT_PAGE_CACHE_CONTROL },
	});
}, "showcaseTournaments");

/** The latest sendou.ink updates posted on Bluesky. */
export const changelog = query(async () => {
	"use server";

	const items = await cachified({
		key: "front-changelog",
		cache,
		ttl: ttl(hoursToMilliseconds(1)),
		staleWhileRevalidate: ttl(hoursToMilliseconds(2)),
		async getFreshValue() {
			return Changelog.get();
		},
	});

	return respond(items, {
		headers: { "Cache-Control": FRONT_PAGE_CACHE_CONTROL },
	});
}, "changelog");

/** The top players and teams of the current (or last) SendouQ season's leaderboards. */
export const topLeaderboards = query(async () => {
	"use server";

	return respond(await cachedLeaderboards(), {
		headers: { "Cache-Control": FRONT_PAGE_CACHE_CONTROL },
	});
}, "topLeaderboards");

/** The Splatoon 3 rotations with the server's time, which the rotations are shown against until hydrated. */
export const splatoonRotations = query(async () => {
	"use server";

	return {
		rotations: await SplatoonRotationRepository.findAll(),
		now: databaseTimestampNow(),
	};
}, "splatoonRotations");

/** The weapons of the viewer's match profile, `null` when logged out or none picked. */
export const viewerWeaponPool = query(async () => {
	"use server";

	const user = getUser();
	if (!user) return null;

	return (
		(await MatchProfileRepository.findSettingsByUserId(user.id)).weaponPool ??
		null
	);
}, "viewerWeaponPool");

export interface LeaderboardEntry {
	name: string;
	url: string;
	avatarUrl: string | null;
	power: number;
}

const ENTRIES_PER_LEADERBOARD = 5;

function cachedLeaderboards(): Promise<{
	user: LeaderboardEntry[];
	team: LeaderboardEntry[];
}> {
	return cachified({
		key: "front-leaderboard",
		cache,
		ttl: ttl(hoursToMilliseconds(1)),
		staleWhileRevalidate: ttl(hoursToMilliseconds(2)),
		async getFreshValue() {
			const season = Seasons.currentOrPrevious()?.nth ?? 1;

			const team = await LeaderboardRepository.findTeamLeaderboardBySeason({
				season,
				onlyOneEntryPerUser: true,
			});
			const user = await cachedFullUserLeaderboard(season);

			return {
				user: user.slice(0, ENTRIES_PER_LEADERBOARD).map((entry) => ({
					power: entry.power,
					name: entry.username,
					url: userPage(entry),
					avatarUrl: entry.avatar ? avatarUrl(entry.avatar, "sm") : null,
				})),
				team: team
					.filter((entry) => entry.team && entry.placementRank !== null)
					.slice(0, ENTRIES_PER_LEADERBOARD)
					.map((entry) => {
						const entryTeam = entry.team as Pick<
							Tables["Team"],
							"id" | "name" | "customUrl"
						> & { avatarUrl: string | null };

						return {
							power: entry.power,
							name: entryTeam.name,
							url: teamPage(entryTeam.customUrl),
							avatarUrl: entryTeam.avatarUrl,
						};
					}),
			};
		},
	});
}
