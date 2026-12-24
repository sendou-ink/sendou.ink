import { query } from "@solidjs/router";
import { addMonths, format, startOfMonth, subMonths } from "date-fns";
import * as R from "remeda";
import * as v from "valibot";
import { getUser } from "~/features/auth/core/user.server";
import * as Badges from "~/features/badges/core/Badges.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { hasPermission } from "~/modules/permissions/utils";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import { notFound } from "~/utils/remix.server";
import { eventLeaderboards } from "../core/leaderboards.server";
import * as Series from "../core/Series";
import { getSeriesTentativeTier } from "../core/tentativeTiers.server";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import {
	ESTABLISHED_ORG,
	MONTH_PARAM_FORMAT,
	TOURNAMENT_SERIES_LEADERBOARD_SIZE,
} from "../tournament-organization-constants";
import type { tournamentOrganizationSearchParams } from "../tournament-organization-search-params";
import { organizationBySlug } from "../tournament-organization-utils.server";

type OrganizationData = Awaited<ReturnType<typeof organizationDetails>>;

export type ActiveOrganizationData = Extract<
	OrganizationData,
	{ isArchived: false }
>;

export type OrganizationSeriesData = NonNullable<
	Awaited<ReturnType<typeof organizationSeries>>
>;

export type OrganizationTrophies = Awaited<
	ReturnType<typeof organizationTrophies>
>;

export type OrganizationEventsData = NonNullable<
	Awaited<ReturnType<typeof organizationEvents>>
>;

export type OrganizationBannedUsers = NonNullable<
	Awaited<ReturnType<typeof organizationBannedUsers>>
>;

export type OrganizationStatsData = Awaited<
	ReturnType<typeof organizationStats>
>;

export type OrganizationSearchParams = SearchParamsValues<
	typeof tournamentOrganizationSearchParams.shape
>;

type PickedSeriesParams = Pick<OrganizationSearchParams, "series" | "source">;

/** The organization of `/org/:slug`, only its name and avatar when it is archived. */
export const organizationDetails = query(async (slug: string) => {
	"use server";

	const org = await organizationBySlug(slug, {
		allowArchived: true,
	});

	if (org.isArchived) {
		return {
			isArchived: true as const,
			organization: {
				name: org.name,
				slug: org.slug,
				avatarUrl: org.avatarUrl,
			},
		};
	}

	return {
		isArchived: false as const,
		organization: org,
		canBeArchived: await TournamentOrganizationRepository.hasPlayedTournament(
			org.id,
		),
		hasTrophies: await TrophyRepository.existsByOrganizationId(org.id),
	};
}, "organizationDetails");

/** The trophies the organization hands out with their models, loaded when the rewards tab is first opened. */
export const organizationTrophies = query(async (slug: string) => {
	"use server";

	const org = await organizationBySlug(slug);

	return TrophyRepository.findByOrganizationId(org.id);
}, "organizationTrophies");

/**
 * The events the organization page lists: those of the month viewed (the current one by default), or a page of those
 * of the series picked (or matched by `source`, an event name). `null` for an archived org.
 */
export const organizationEvents = query(
	async (slug: string, searchParams: OrganizationSearchParams) => {
		"use server";

		const parsedSearchParams = v.safeParse(
			organizationSearchParamsSchema,
			searchParams,
		);
		if (!parsedSearchParams.success) notFound();
		const { page } = parsedSearchParams.output;
		const month = parsedSearchParams.output.month ?? new Date().getMonth();
		const year = parsedSearchParams.output.year ?? new Date().getFullYear();

		const org = await organizationBySlug(slug, {
			allowArchived: true,
		});
		if (org.isArchived) return null;

		const series = pickedSeries(org.series, parsedSearchParams.output);

		return {
			events: series
				? await TournamentOrganizationRepository.findPaginatedEventsBySeries({
						organizationId: org.id,
						eventNameFilter: Series.eventNameFilter({
							series,
							organizationSeries: org.series,
						}),
						page,
					})
				: await TournamentOrganizationRepository.findEventsByMonth({
						month,
						year,
						organizationId: org.id,
					}),
			page,
			month,
			year,
			now: databaseTimestampNow(),
		};
	},
	"organizationEvents",
);

/**
 * The series the organization page shows, picked or matched by `source` (an event name), with its leaderboard: the
 * same on every page of its events. `null` without one or for an archived org.
 */
export const organizationSeries = query(
	async (slug: string, picked: PickedSeriesParams) => {
		"use server";

		const user = getUser();
		const parsedPicked = v.safeParse(pickedSeriesSchema, picked);
		if (!parsedPicked.success) notFound();

		const org = await organizationBySlug(slug, {
			allowArchived: true,
		});
		if (org.isArchived) return null;

		const series = pickedSeries(org.series, parsedPicked.output);
		if (!series) return null;

		const { leaderboard, ...rest } =
			(await seriesStuff({
				organizationId: org.id,
				eventNameFilter: Series.eventNameFilter({
					series,
					organizationSeries: org.series,
				}),
				userId: user?.id,
			})) ?? {};

		return {
			id: series.id,
			name: series.name,
			description: series.description,
			leaderboard: series.showLeaderboard ? leaderboard : null,
			tentativeTier: getSeriesTentativeTier({
				organizationId: org.id,
				seriesId: series.id,
			}),
			...rest,
		};
	},
	"organizationSeries",
);

/** The users the organization banned, `null` unless the viewer may ban (or the organization is archived). */
export const organizationBannedUsers = query(async (slug: string) => {
	"use server";

	const user = getUser();
	const org = await organizationBySlug(slug, {
		allowArchived: true,
	});

	if (org.isArchived || !hasPermission(org, "BAN", user)) {
		return null;
	}

	return TournamentOrganizationRepository.findAllBannedUsersByOrganizationId(
		org.id,
	);
}, "organizationBannedUsers");

/** What the organization edit form starts from, for the organization's admins. */
export const organizationEditForm = query(async (slug: string) => {
	"use server";

	const org = await organizationBySlug(slug);

	requirePermission(org, "EDIT");

	return {
		organization: org,
		helpdeskWebhookUrls:
			await TournamentOrganizationRepository.findHelpdeskWebhookUrlsById(
				org.id,
			),
		badgeOptions: await Badges.attachable({
			managerIds: org.members.map((member) => member.id),
			attached: org.badges,
		}),
	};
}, "organizationEditForm");

/** The active participants of the organization's events per recent full month, for its admins' stats page. */
export const organizationStats = query(async (slug: string) => {
	"use server";

	const org = await organizationBySlug(slug);

	requirePermission(org, "EDIT");

	const fullMonths = recentFullMonths(ESTABLISHED_ORG.MONTHS_CONSIDERED);

	const monthlyStats: Array<{ month: string; count: number }> = [];
	for (const month of fullMonths) {
		monthlyStats.push({
			month: format(month, MONTH_PARAM_FORMAT),
			count: await TournamentOrganizationRepository.countActiveParticipants({
				organizationId: org.id,
				startTime: dateToDatabaseTimestamp(month),
				endTime: dateToDatabaseTimestamp(addMonths(month, 1)),
			}),
		});
	}

	const averageMonthlyParticipants =
		R.mean(monthlyStats.map((stat) => stat.count)) ?? 0;

	return {
		monthlyStats,
		averageMonthlyParticipants,
	};
}, "organizationStats");

const organizationSearchParamsSchema = v.object({
	month: v.nullable(
		v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(11)),
	),
	year: v.nullable(
		v.pipe(v.number(), v.integer(), v.minValue(2020), v.maxValue(2100)),
	),
	series: v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
	page: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)),
	source: v.nullable(v.pipe(v.string(), v.maxLength(200))),
});

const pickedSeriesSchema = v.pick(organizationSearchParamsSchema, [
	"series",
	"source",
]);

function pickedSeries<T extends { id: number; substringMatches: string[] }>(
	allSeries: T[],
	{ series: seriesId, source }: PickedSeriesParams,
) {
	if (seriesId) return allSeries.find(({ id }) => id === seriesId);
	if (!source) return undefined;

	return Series.findByEventName({
		series: allSeries,
		eventName: source,
	});
}

async function seriesStuff({
	organizationId,
	eventNameFilter,
	userId,
}: {
	organizationId: number;
	eventNameFilter: Series.EventNameFilter;
	userId?: number;
}) {
	const events = await TournamentOrganizationRepository.findAllEventsBySeries({
		organizationId,
		eventNameFilter,
	});

	if (events.length === 0) return null;

	const fullLeaderboard = await eventLeaderboards(events);
	const leaderboard = fullLeaderboard.slice(
		0,
		TOURNAMENT_SERIES_LEADERBOARD_SIZE,
	);

	const ownEntryIdx =
		userId && !leaderboard.some((entry) => entry.user.id === userId)
			? fullLeaderboard.findIndex((entry) => entry.user.id === userId)
			: -1;

	return {
		leaderboard,
		ownEntry:
			ownEntryIdx !== -1
				? {
						entry: fullLeaderboard[ownEntryIdx],
						placement: ownEntryIdx + 1,
					}
				: null,
		eventsCount: events.length,
		logoUrl: events[0].logoUrl,
		established: events.at(-1)!.startsAt,
	};
}

/** The `count` most recent full months (excluding the current), most recent first. */
function recentFullMonths(count: number) {
	const months: Date[] = [];
	const thisMonthStart = startOfMonth(new Date());

	for (let index = 0; index < count; index++) {
		months.push(subMonths(thisMonthStart, index + 1));
	}

	return months;
}
