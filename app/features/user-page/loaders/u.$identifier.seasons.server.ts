import type { LoaderFunctionArgs } from "react-router";
import * as ModAuditLogRepository from "~/features/admin/ModAuditLogRepository.server";
import { requireUser } from "~/features/auth/core/user.server";
import * as SeasonSummary from "~/features/img-export/core/SeasonSummary";
import { cachedTeamLeaderboard } from "~/features/leaderboards/core/leaderboards.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import { ordinalToRoundedSp } from "~/features/mmr/mmr-utils";
import * as SkillRepository from "~/features/mmr/SkillRepository.server";
import { rankedUserSkill } from "~/features/mmr/tiered.server";
import * as MapResults from "~/features/sendouq-match/core/MapResults";
import * as PlayerStatRepository from "~/features/sendouq-match/PlayerStatRepository.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as SQMatchRepository from "~/features/sendouq-match/SQMatchRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import { userPageUserId } from "~/features/user-page/user-page-context.server";
import type { SerializeFrom } from "~/utils/remix";
import { userSeasonsSearchParams } from "../user-page-search-params";

export type UserSeasonsPageLoaderData = NonNullable<
	SerializeFrom<typeof loader>
>;

export const loader = async ({ url }: LoaderFunctionArgs) => {
	const loggedInUser = requireUser();
	const { season: seasonParam, staffDialog } =
		userSeasonsSearchParams.parse(url);

	const userId = userPageUserId();
	const seasonsParticipatedIn =
		await LeaderboardRepository.findSeasonsParticipatedInByUserId(userId);

	if (seasonsParticipatedIn.length === 0) {
		return null;
	}

	const season = seasonParam ?? seasonsParticipatedIn[0];
	const isStaff = loggedInUser.roles.includes("STAFF");

	const seasonOverviews = await Promise.all(
		seasonsParticipatedIn.map(async (nth) => {
			const skill = await rankedUserSkill({ season: nth, userId });

			return {
				season: nth,
				tier: skill?.tier ?? null,
				sp: skill ? ordinalToRoundedSp(skill.ordinal) : null,
			};
		}),
	);

	return {
		season,
		seasonsParticipatedIn,
		seasonOverviews,
		hasCalculatedSkill: seasonOverviews.some(
			(overview) => overview.season === season && overview.tier !== null,
		),
		activeDays: await SkillRepository.findSeasonActiveDaysByUserId({
			season,
			userId,
			timeZone: getViewerTimezone() ?? "UTC",
		}),
		statsPeek: await statsPeek({ season, userId }),
		teamEntry: await teamEntry({ season, userId }),
		canceled:
			isStaff && staffDialog === "canceled-matches"
				? await SQMatchRepository.findSeasonCanceledMatchesByUserId({
						season,
						userId,
					})
				: null,
		publicNotes:
			isStaff && staffDialog === "public-notes"
				? await ModAuditLogRepository.findSeasonByUserId({
						season,
						userId,
						type: "SENDOUQ_PUBLIC_NOTE",
					})
				: null,
	};
};

async function statsPeek(args: { season: number; userId: number }) {
	const stages = MapResults.byStage(
		await PlayerStatRepository.findMapResultsByUserId({
			userId: args.userId,
			seasons: [args.season],
		}),
	);
	const weapons =
		await ReportedWeaponRepository.findSeasonReportedWeaponsByUserId(args);
	const { mates } = await PlayerStatRepository.findPlayerResultsByUserId(args);
	const [topMate] = await PlayerStatRepository.findAllPlayerResultUsers(
		mates.slice(0, 1),
	);

	const topWeapon = SeasonSummary.topWeaponUsages(weapons).at(0) ?? null;

	return {
		bestStage:
			SeasonSummary.bestStage(stages) ??
			SeasonSummary.mostPlayedStage(stages) ??
			null,
		topWeapon,
		topMode: topWeapon ? null : SeasonSummary.topModeUsage(stages),
		topMate: topMate
			? {
					user: topMate.user,
					setsCount: topMate.setWins + topMate.setLosses,
				}
			: null,
	};
}

/** The user's highest roster on the season's "all rosters" team leaderboard */
async function teamEntry({
	season,
	userId,
}: {
	season: number;
	userId: number;
}) {
	const entry = (
		await cachedTeamLeaderboard({ season, onlyOneEntryPerUser: false })
	).find((rosterEntry) =>
		rosterEntry.members.some((member) => member.id === userId),
	);
	if (!entry) return null;

	return {
		placement: entry.placementRank,
		sp: entry.power,
		members: entry.members,
		team: entry.team ?? null,
	};
}
