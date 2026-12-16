import { requireUser } from "~/features/auth/core/user.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import * as SkillRepository from "~/features/mmr/SkillRepository.server";
import { rankedUserSkill } from "~/features/mmr/tiered.server";
import * as MapResults from "~/features/sendouq-match/core/MapResults";
import * as PlayerStatRepository from "~/features/sendouq-match/PlayerStatRepository.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import { userPageUserId } from "~/features/user-page/user-page-context.server";
import type { LoaderFunctionArgs } from "~/utils/http";
import type { SerializeFrom } from "~/utils/remix";
import * as SeasonPlayerActivity from "../core/SeasonPlayerActivity";
import { userSeasonsStatsSearchParams } from "../user-page-search-params";

export type UserSeasonsStatsLoaderData = NonNullable<
	SerializeFrom<typeof loader>
>;

const OVERVIEW_PLAYERS_COUNT = 4;

export const loader = async ({ url }: LoaderFunctionArgs) => {
	requireUser();
	const { season: seasonParam, tab } = userSeasonsStatsSearchParams.parse(url);

	const userId = userPageUserId();
	const seasonsParticipatedIn =
		await LeaderboardRepository.findSeasonsParticipatedInByUserId(userId);

	if (seasonsParticipatedIn.length === 0) {
		return null;
	}

	const args = { season: seasonParam ?? seasonsParticipatedIn[0], userId };
	const tabToLoad = seasonsParticipatedIn.includes(args.season) ? tab : null;

	return {
		season: args.season,
		seasonsParticipatedIn,
		tab,
		overview: tabToLoad === "overview" ? await overview(args) : null,
		stages:
			tabToLoad === "stages"
				? MapResults.byStage(await seasonMapResults(args))
				: null,
		weapons:
			tabToLoad === "weapons"
				? await ReportedWeaponRepository.findSeasonReportedWeaponsByUserId(args)
				: null,
		players:
			tabToLoad === "mates" || tabToLoad === "enemies"
				? await playersWithActivity({
						...args,
						type: tabToLoad === "mates" ? "MATE" : "ENEMY",
					})
				: null,
	};
};

async function overview(args: { season: number; userId: number }) {
	const skill = await rankedUserSkill(args);
	const mapResults = await seasonMapResults(args);
	const { sets, mates, enemies } =
		await PlayerStatRepository.findPlayerResultsByUserId(args);
	const tournamentPlacements =
		await PlayerStatRepository.findSeasonTournamentPlacementsByUserId(args);
	const skills = await SkillRepository.findSeasonProgressionByUserId({
		...args,
		timeZone: getViewerTimezone() ?? "UTC",
	});
	const weapons =
		await ReportedWeaponRepository.findSeasonReportedWeaponsByUserId(args);

	return {
		skill,
		winrates: { maps: MapResults.total(mapResults), sets },
		tournaments: {
			count: tournamentPlacements.length,
			bestPlacement:
				tournamentPlacements.length > 0
					? Math.min(...tournamentPlacements.map((t) => t.placement))
					: null,
		},
		skills,
		stages: MapResults.byStage(mapResults),
		weapons,
		mates: await PlayerStatRepository.findAllPlayerResultUsers(
			mates.slice(0, OVERVIEW_PLAYERS_COUNT),
		),
		enemies: await PlayerStatRepository.findAllPlayerResultUsers(
			enemies.slice(0, OVERVIEW_PLAYERS_COUNT),
		),
	};
}

function seasonMapResults({
	season,
	userId,
}: {
	season: number;
	userId: number;
}) {
	return PlayerStatRepository.findMapResultsByUserId({
		userId,
		seasons: [season],
	});
}

async function playersWithActivity(args: {
	season: number;
	userId: number;
	type: "MATE" | "ENEMY";
}) {
	const { mates, enemies } =
		await PlayerStatRepository.findPlayerResultsByUserId(args);
	const players = await PlayerStatRepository.findAllPlayerResultUsers(
		args.type === "MATE" ? mates : enemies,
	);
	const setParticipants =
		await PlayerStatRepository.findSeasonSetParticipantsByUserId(args);

	const activity = SeasonPlayerActivity.summarize(setParticipants);

	return {
		activityWeeks: activity.weeks,
		list: players.map((player) => ({
			...player,
			setsPerWeek: activity.players[args.type].get(player.user.id) ?? [],
		})),
	};
}
