import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import * as v from "valibot";
import * as ModAuditLogRepository from "~/features/admin/ModAuditLogRepository.server";
import { requireUser } from "~/features/auth/core/user.server";
import * as SeasonSummary from "~/features/img-export/core/SeasonSummary";
import {
	cachedTeamLeaderboard,
	findUserTeamEntry,
} from "~/features/leaderboards/core/leaderboards.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import { ordinalToRoundedSp, ordinalToSp } from "~/features/mmr/mmr-utils";
import * as SkillRepository from "~/features/mmr/SkillRepository.server";
import { rankedUserSkill } from "~/features/mmr/tiered.server";
import * as MapResults from "~/features/sendouq-match/core/MapResults";
import * as PlayerStatRepository from "~/features/sendouq-match/PlayerStatRepository.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as SQMatchRepository from "~/features/sendouq-match/SQMatchRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import {
	databaseTimestampToDate,
	dateToYYYYMMDDInTimeZone,
} from "~/utils/dates";
import { badRequest, forbidden } from "~/utils/http-errors.server";
import { invariant } from "~/utils/invariant";
import { avatarUrl } from "~/utils/urls";
import * as SeasonPlayerActivity from "../core/SeasonPlayerActivity";
import * as UserRepository from "../UserRepository.server";
import {
	type SeasonResultSource,
	WEAPON_USAGE_CACHE_CONTROL,
} from "../user-page-constants";
import { weaponUsageQuerySchema } from "../user-page-schemas";
import type {
	userSeasonResultsSearchParams,
	userSeasonsSearchParams,
	userSeasonsStatsSearchParams,
} from "../user-page-search-params";
import { pageUserId } from "../user-page-utils.server";

export type UserSeasonsData = NonNullable<
	Awaited<ReturnType<typeof userSeasons>>
>;

export type UserSeasonResultsData = NonNullable<
	Awaited<ReturnType<typeof userSeasonResults>>
>;

export type UserSeasonStatsData = NonNullable<
	Awaited<ReturnType<typeof userSeasonStats>>
>;

const OVERVIEW_PLAYERS_COUNT = 4;
const BEST_SETS_COUNT = 3;
/** The graphic shows fewer than this when it also has weapons to show */
const TOP_MATES_COUNT = 6;

/**
 * The user's SendouQ seasons for a logged in viewer: the season viewed (the latest one by default) with its peek of
 * stats, and staff's dialog of the season picked by `staffDialog`. `null` for a user who has played no season.
 */
export const userSeasons = query(
	async (
		identifier: string,
		{
			season: seasonParam,
			staffDialog,
		}: SearchParamsValues<typeof userSeasonsSearchParams.shape>,
	) => {
		"use server";

		const loggedInUser = requireUser();
		const userId = await pageUserId(identifier);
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
				(seasonOverview) =>
					seasonOverview.season === season && seasonOverview.tier !== null,
			),
			activeDays: await SkillRepository.findSeasonActiveDaysByUserId({
				season,
				userId,
				timeZone: getViewerTimezone() ?? "UTC",
			}),
			statsPeek: await statsPeek({ season, userId }),
			teamEntry: await teamLeaderboardEntry({ season, userId }),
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
	},
	"userSeasons",
);

/**
 * A page of the user's results of a season (the latest one by default) for a logged in viewer, `null` for a user who
 * has played no season.
 */
export const userSeasonResults = query(
	async (
		identifier: string,
		{
			season: seasonParam,
			page,
			source,
		}: SearchParamsValues<typeof userSeasonResultsSearchParams.shape>,
	) => {
		"use server";

		requireUser();

		const userId = await pageUserId(identifier);
		const season =
			seasonParam ??
			(
				await LeaderboardRepository.findSeasonsParticipatedInByUserId(userId)
			).at(0);

		if (typeof season !== "number") {
			return null;
		}

		return seasonResults({ season, userId, page, source });
	},
	"userSeasonResults",
);

/**
 * The stats of the user's season (the latest one by default) for a logged in viewer, only those of the tab viewed
 * loaded. `null` for a user who has played no season.
 */
export const userSeasonStats = query(
	async (
		identifier: string,
		{
			season: seasonParam,
			tab,
		}: SearchParamsValues<typeof userSeasonsStatsSearchParams.shape>,
	) => {
		"use server";

		requireUser();

		const userId = await pageUserId(identifier);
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
					? await ReportedWeaponRepository.findSeasonReportedWeaponsByUserId(
							args,
						)
					: null,
			players:
				tabToLoad === "mates" || tabToLoad === "enemies"
					? await playersWithActivity({
							...args,
							type: tabToLoad === "mates" ? "MATE" : "ENEMY",
						})
					: null,
		};
	},
	"userSeasonStats",
);

/** How often the user and their mates and opponents used each weapon on the stage and mode during the season. */
export const weaponUsage = query(
	async (args: v.InferOutput<typeof weaponUsageQuerySchema>) => {
		"use server";
		if (!v.is(weaponUsageQuerySchema, args)) badRequest();

		return respond(
			await ReportedWeaponRepository.findAllWeaponUsageStats(args),
			{ headers: { "Cache-Control": WEAPON_USAGE_CACHE_CONTROL } },
		);
	},
	"weaponUsage",
);

/** What the user's season summary graphic shows, for the viewers allowed to export it (see `SeasonSummary.canExportSeasonSummary`). */
export const seasonSummaryGraphic = query(
	async (identifier: string, season: number) => {
		"use server";

		const loggedInUser = requireUser();
		if (!Seasons.allStarted(new Date()).includes(season)) {
			badRequest();
		}

		const userId = await pageUserId(identifier);

		const timeZone = getViewerTimezone() ?? "UTC";
		const seasonsParticipatedIn =
			await LeaderboardRepository.findSeasonsParticipatedInByUserId(userId);
		const skill = await rankedUserSkill({ season, userId });

		if (
			!skill ||
			!SeasonSummary.canExportSeasonSummary({
				loggedInUser,
				profileUserId: userId,
				season,
				seasonsParticipatedIn,
				hasCalculatedSkill: true,
			})
		) {
			forbidden();
		}

		const peakOrdinal = await SkillRepository.findSeasonPeakOrdinalByUserId({
			userId,
			season,
		});
		const setScores = await PlayerStatRepository.findSeasonSetScoresByUserId({
			userId,
			season,
		});
		const { sets: setWinrate, mates } =
			await PlayerStatRepository.findPlayerResultsByUserId({ userId, season });
		const mapResults = await seasonMapResults({ userId, season });
		const mapWinrate = MapResults.total(mapResults);

		const teamEntry = await findUserTeamEntry({ season, userId });

		const topMates = await PlayerStatRepository.findAllPlayerResultUsers(
			mates.slice(0, TOP_MATES_COUNT),
		);

		const countries = await UserRepository.findCountriesByUserIds([
			...(teamEntry?.entry.members.map((member) => member.id) ?? []),
			...topMates.map((mate) => mate.user.id),
		]);

		const bestSets = await PlayerStatRepository.findSeasonBestSetsByUserId({
			userId,
			season,
			limit: BEST_SETS_COUNT,
		});
		const bestRun = SeasonSummary.bestTournamentRun(
			(
				await PlayerStatRepository.findSeasonTournamentRunsByUserId({
					userId,
					season,
				})
			).map((run) => ({
				...run,
				topEightAvgSp:
					typeof run.topEightAvgOrdinal === "number"
						? ordinalToSp(run.topEightAvgOrdinal)
						: null,
			})),
		);

		return {
			season,
			tier: skill.tier,
			sp: ordinalToSp(skill.ordinal),
			setsWon: setWinrate.wins,
			setsLost: setWinrate.losses,
			mapsWon: mapWinrate.wins,
			mapsLost: mapWinrate.losses,
			longestWinStreak: SeasonSummary.longestWinStreak(setScores),
			clutch: SeasonSummary.clutchRecord(setScores),
			soloRank: skill.leaderboardPlacement,
			teamRank: teamEntry
				? {
						rank: teamEntry.rank,
						sp: teamEntry.entry.power,
						mates: teamEntry.entry.members
							.filter((member) => member.id !== userId)
							.map((member) => ({
								name: member.username,
								countryCode: countries.get(member.id),
							})),
						team: teamEntry.entry.team
							? {
									name: teamEntry.entry.team.name,
									logoUrl: teamEntry.entry.team.avatarUrl ?? undefined,
								}
							: undefined,
					}
				: undefined,
			topMates: topMates.map((mate) => ({
				player: {
					name: mate.user.username,
					countryCode: countries.get(mate.user.id),
				},
				userId: mate.user.id,
				avatarUrl: mate.user.avatar
					? avatarUrl(mate.user.avatar, "sm")
					: undefined,
				setsCount: mate.setWins + mate.setLosses,
			})),
			bestStage: SeasonSummary.bestStage(MapResults.byStage(mapResults)),
			peakSp: ordinalToSp(peakOrdinal ?? skill.ordinal),
			spProgression: (
				await SkillRepository.findSeasonProgressionByUserId({
					userId,
					season,
					timeZone,
				})
			).map((point) => ({ date: point.date, sp: ordinalToSp(point.ordinal) })),
			activeDays: await SkillRepository.findSeasonActiveDaysByUserId({
				userId,
				season,
				timeZone,
			}),
			bestSets: bestSets.map((set) => ({
				opponentPlayers: set.opponentPlayers.map((player) => ({
					name: player.username,
					countryCode: player.country ?? undefined,
				})),
				ownScore: set.ownScore,
				opponentScore: set.opponentScore,
				opponentSp: ordinalToSp(set.avgOpponentOrdinal),
				context: set.tournamentName ?? "SendouQ",
			})),
			bestTournament: bestRun
				? {
						name: bestRun.name,
						logoUrl: bestRun.logoUrl,
						tier: bestRun.tier ?? undefined,
						placement: bestRun.placement,
						teamsCount: bestRun.teamsCount,
					}
				: undefined,
			topWeapons: SeasonSummary.topWeaponUsages(
				await ReportedWeaponRepository.findSeasonReportedWeaponsByUserId({
					userId,
					season,
				}),
			),
		};
	},
	"seasonSummaryGraphic",
);

async function statsPeek(args: { season: number; userId: number }) {
	const stages = MapResults.byStage(await seasonMapResults(args));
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
async function teamLeaderboardEntry({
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

/** A page of season results grouped by day in the viewer's time zone, each day summarized including its sets on other pages. */
async function seasonResults(args: {
	season: number;
	userId: number;
	page: number;
	source: SeasonResultSource;
}) {
	const results = await SQMatchRepository.findSeasonResultsByUserId(args);
	const timeZone = getViewerTimezone() ?? "UTC";

	const resultsByDate = new Map<string, typeof results>();
	for (const result of results) {
		const date = dateToYYYYMMDDInTimeZone(
			databaseTimestampToDate(result.createdAt),
			timeZone,
		);
		resultsByDate.set(date, [...(resultsByDate.get(date) ?? []), result]);
	}

	const summaries =
		resultsByDate.size > 0
			? await SQMatchRepository.findSeasonDaySummariesByUserId({
					...args,
					dates: Array.from(resultsByDate.keys()),
					timeZone,
				})
			: [];

	return {
		days: Array.from(resultsByDate, ([date, dayResults]) => {
			const summary = summaries.find((day) => day.date === date);
			invariant(summary, `Missing summary of ${date}`);

			return { summary, results: dayResults };
		}),
		currentPage: args.page,
		pagesCount: await SQMatchRepository.countSeasonResultPagesByUserId(args),
	};
}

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
