import { query } from "@solidjs/router";
import { isSameMonth, startOfMonth, subMonths } from "date-fns";
import * as R from "remeda";
import * as ArtRepository from "~/features/art/ArtRepository.server";
import * as ArtListing from "~/features/art/core/ArtListing";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as AvatarAccessoryRepository from "~/features/avatar-accessory/AvatarAccessoryRepository.server";
import * as AvatarAccessory from "~/features/avatar-accessory/core/AvatarAccessory";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as FriendRepository from "~/features/friends/FriendRepository.server";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as UserReportRepository from "~/features/user-report/UserReportRepository.server";
import * as VodRepository from "~/features/vods/VodRepository.server";
import { VODS_PAGE_BATCH_SIZE } from "~/features/vods/vods-constants";
import { userVodsSearchParams } from "~/features/vods/vods-search-params";
import { getServerTFunction } from "~/modules/i18n/i18next.server";
import type { GameBadgeId } from "~/modules/in-game-lists/game-badge-ids";
import { requireRole } from "~/modules/permissions/guards.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { databaseTimestampToDate } from "~/utils/dates";
import { redirect } from "~/utils/http";
import { logger } from "~/utils/logger";
import { notFoundIfNullish, paginateQuery } from "~/utils/remix.server";
import type { NoArgsQueryData } from "~/utils/types";
import {
	userPage,
	userResultsEditHighlightsPage,
	userResultsPage,
	userVodsPage,
} from "~/utils/urls";
import { convertSnowflakeToDate } from "~/utils/users";
import type { LoadedWidget } from "../core/widgets/types";
import * as UserRepository from "../UserRepository.server";
import {
	HIGHLIGHTS_RESULTS_MAX,
	RESULTS_PER_PAGE,
} from "../user-page-constants";
import { userResultsSearchParams } from "../user-page-search-params";
import { userPageRedirectPath } from "../user-page-urls";
import { pageUserId, pageUserOf } from "../user-page-utils.server";

export type UserPageLayoutData = Awaited<ReturnType<typeof userPageLayout>>;

export type UserResultsData = Awaited<ReturnType<typeof userResults>>;

export type WidgetsFormData = NoArgsQueryData<typeof widgetsForm>;

const REPORT_GRAPH_MONTHS = 12;

/**
 * The user of `/u/:identifier` (their id or custom URL) as every tab of their page shows them, with the counts of
 * their tabs and the friends they share with the viewer.
 */
export const userPageLayout = query(async (identifier: string) => {
	"use server";

	const loggedInUser = getUser();
	const pageUser = await pageUserOf(identifier);

	const user = notFoundIfNullish(
		await UserRepository.findLayoutDataById(pageUser.id, loggedInUser?.id),
	);

	const mutualFriends =
		loggedInUser && loggedInUser.id !== user.id
			? await FriendRepository.findMutualFriends({
					loggedInUserId: loggedInUser.id,
					targetUserId: user.id,
				})
			: [];

	return {
		user,
		customTheme: user.customTheme,
		mutualFriends,
	};
}, "userPageLayout");

/**
 * Redirects `path` (a user page path with its search) to where `userPageRedirectPath` says it belongs: the user's
 * custom URL in place of their id, a placeholder user's results. Read by the page only when it should redirect.
 */
export const userPageRedirect = query(
	async (identifier: string, path: string) => {
		"use server";

		const pageUser = await pageUserOf(identifier);
		const redirectPath = userPageRedirectPath(
			new URL(String(path), "https://sendou.ink"),
			pageUser,
		);
		if (redirectPath) throw redirect(redirectPath);

		return null;
	},
	"userPageRedirect",
);

/** The widgets of the user's profile, with the user's own card. */
export const userWidgets = query(async (identifier: string) => {
	"use server";

	const userId = await pageUserId(identifier);

	const userCards = await UserCardRepository.findAllByUserIds({
		userIds: [userId],
	});

	const widgets = await UserRepository.findWidgetsByUserId(userId);

	return {
		widgets,
		gameBadgeNames: shownGameBadgeNames(widgets),
		...userCards,
	};
}, "userWidgets");

/** The art the user made and the art made of them, and how many of theirs awaits approval on their own page. */
export const userArt = query(async (identifier: string) => {
	"use server";

	const loggedInUser = getUser();
	const userId = await pageUserId(identifier);

	const arts = await ArtRepository.findArtsByUserId(userId);

	return {
		arts,
		tagCounts: ArtListing.tagCounts(arts),
		unvalidatedArtCount:
			userId === loggedInUser?.id
				? await ImageRepository.countUnvalidatedArt(userId)
				: 0,
	};
}, "userArt");

/** A page of the VoDs the user plays in, a page past the last redirects to the last. */
export const userVods = query(
	async (
		identifier: string,
		{ page }: SearchParamsValues<typeof userVodsSearchParams.shape>,
	) => {
		"use server";

		const pageUser = await pageUserOf(identifier);

		const vods = await VodRepository.findVods({
			userId: pageUser.id,
			limit: VODS_PAGE_BATCH_SIZE,
			offset: (page - 1) * VODS_PAGE_BATCH_SIZE,
		});
		const totalCount = await VodRepository.countVods({ userId: pageUser.id });

		return {
			vods,
			...paginateQuery({
				page,
				pageSize: VODS_PAGE_BATCH_SIZE,
				totalCount,
				pageHref: (lastPage) =>
					userVodsSearchParams.href(userVodsPage(pageUser), {
						page: lastPage,
					}),
			}),
		};
	},
	"userVods",
);

/**
 * A page of the user's results, only the highlighted ones by default when they picked some. The other filters are
 * for logged in viewers.
 */
export const userResults = query(
	async (
		identifier: string,
		searchParams: SearchParamsValues<typeof userResultsSearchParams.shape>,
	) => {
		"use server";

		const pageUser = await pageUserOf(identifier);

		return resultsPage({
			userId: pageUser.id,
			searchParams,
			canFilter: Boolean(getUser()),
			showHighlightsOnly: searchParams.highlightsOnly,
			pagination: {
				limit: RESULTS_PER_PAGE,
				offset: (searchParams.page - 1) * RESULTS_PER_PAGE,
			},
			pageHref: (page) =>
				userResultsSearchParams.href(userResultsPage(pageUser), {
					...searchParams,
					page,
				}),
		});
	},
	"userResults",
);

/** The user's results (up to the highlights' max) to pick their highlights from. */
export const userResultHighlights = query(
	async (
		identifier: string,
		searchParams: SearchParamsValues<typeof userResultsSearchParams.shape>,
	) => {
		"use server";

		const pageUser = await pageUserOf(identifier);

		return resultsPage({
			userId: pageUser.id,
			searchParams,
			canFilter: false,
			showHighlightsOnly: false,
			pagination: { limit: HIGHLIGHTS_RESULTS_MAX },
			pageHref: (page) =>
				userResultsSearchParams.href(userResultsEditHighlightsPage(pageUser), {
					...searchParams,
					page,
				}),
		});
	},
	"userResultHighlights",
);

/** The profile edit form of the viewer's own page, a redirect to the page for anyone else's. */
export const userProfileForm = query(async (identifier: string) => {
	"use server";

	const user = requireUser();
	const userToBeEdited = await pageUserOf(identifier);
	if (user.id !== userToBeEdited.id) {
		throw redirect(userPage(userToBeEdited));
	}

	const userProfile = (await UserRepository.findEditableProfileById(user.id))!;

	const availableAccessories = AvatarAccessory.availableAt(new Date());

	return {
		user: userProfile,
		avatarAccessories:
			availableAccessories.length > 0
				? {
						available: availableAccessories,
						...(await AvatarAccessoryRepository.findOwn()),
					}
				: null,
	};
}, "userProfileForm");

/** The viewer's widgets and the badges and trophies their settings pick from, for the widget editor. */
export const widgetsForm = query(async () => {
	"use server";

	const user = requireUser();

	const currentWidgets = await UserRepository.findStoredWidgetsByUserId(
		user.id,
	);

	const badgesOwnedWidget = currentWidgets.find((w) => w.id === "badges-owned");
	const ownedBadges = await BadgeRepository.findByOwnerUserId(
		user.id,
		badgesOwnedWidget?.settings.favoriteBadgeIds ?? [],
	);

	const ownedTrophies = (
		await TrophyRepository.findByOwnerUserIdIncludingHidden(user.id)
	).map(trophySummary);

	const authoredTrophies = (
		await TrophyRepository.findByCreatorUserId(user.id)
	).map(trophySummary);

	return { currentWidgets, ownedBadges, ownedTrophies, authoredTrophies };
}, "widgetsForm");

/** What staff see of the user on their admin tab: account info, friend codes, mod notes, reports and bans. */
export const userAdminInfo = query(async (identifier: string) => {
	"use server";

	const loggedInUser = requireUser();

	requireRole("STAFF");

	const user = notFoundIfNullish(
		await UserRepository.findLayoutDataById(await pageUserId(identifier)),
	);

	logger.info(
		`User ${loggedInUser.username} (#${loggedInUser.id}) is viewing admin tab for user ${user.username} (#${user.id})`,
	);

	const userData = notFoundIfNullish(
		await UserRepository.findModInfoById(user.id),
	);

	const friendCodes = await UserRepository.findFriendCodesByUserId(user.id);

	const reports = await UserReportRepository.findAllByReportedUserId(user.id);

	return {
		...userData,
		discordAccountCreatedAt: userData.discordId
			? convertSnowflakeToDate(userData.discordId).getTime()
			: null,
		friendCodes,
		reports,
		reportsMonthlyCounts: reportsMonthlyCounts(reports),
	};
}, "userAdminInfo");

/** Names of the in-game badges the widgets show by id, translated here so the page does not wait for the names of every badge. */
function shownGameBadgeNames(widgets: LoadedWidget[]): Record<string, string> {
	const t = getServerTFunction(["game-badges"]);

	return Object.fromEntries(
		widgets
			.flatMap((widget) =>
				widget.id === "game-badges" || widget.id === "game-badges-small"
					? widget.data
					: [],
			)
			.map((id) => [id, t(`game-badges:${id as GameBadgeId}`)]),
	);
}

async function resultsPage({
	userId,
	searchParams,
	canFilter,
	showHighlightsOnly,
	pagination,
	pageHref,
}: {
	userId: number;
	searchParams: SearchParamsValues<typeof userResultsSearchParams.shape>;
	canFilter: boolean;
	showHighlightsOnly: boolean;
	pagination: { limit: number; offset?: number };
	pageHref: (page: number) => string;
}) {
	const { page } = searchParams;
	const hasHighlightedResults =
		await UserRepository.hasHighlightedResultsByUserId(userId);

	const filters = canFilter
		? {
				tournamentName: searchParams.tournament ?? undefined,
				teamName: searchParams.team ?? undefined,
				mateUserId: searchParams.mate ?? undefined,
				minTier: searchParams.minTier,
				maxTier: searchParams.maxTier,
				maxPlacement: searchParams.maxPlacement ?? undefined,
				fromYear: searchParams.fromYear ?? undefined,
				toYear: searchParams.toYear ?? undefined,
				source: searchParams.source,
				minParticipantCount: searchParams.minParticipantCount,
			}
		: {};
	/** Turning the highlights off is the one filter a logged out visitor gets. */
	const onlyHighlighted = hasHighlightedResults && showHighlightsOnly;

	const results = await UserRepository.findResultsByUserId(userId, {
		showHighlightsOnly: onlyHighlighted,
		...filters,
		...pagination,
	});
	const totalCount = await UserRepository.countResultsByUserId(userId, {
		showHighlightsOnly: onlyHighlighted,
		...filters,
	});
	const mateUsername = filters.mateUserId
		? await UserRepository.findUsernameById(filters.mateUserId)
		: null;

	return {
		results: {
			value: results,
			...paginateQuery({
				page,
				pageSize: RESULTS_PER_PAGE,
				totalCount,
				pageHref,
			}),
		},
		hasHighlightedResults,
		mateUsername,
	};
}

function trophySummary<
	T extends {
		id: number;
		name: string;
		model: unknown;
		tier: unknown;
		code: unknown;
	},
>(trophy: T) {
	return R.pick(trophy, ["id", "name", "model", "tier", "code"]);
}

function reportsMonthlyCounts(
	reports: Awaited<
		ReturnType<typeof UserReportRepository.findAllByReportedUserId>
	>,
) {
	const now = new Date();

	return Array.from({ length: REPORT_GRAPH_MONTHS }, (_, i) => {
		const month = startOfMonth(subMonths(now, REPORT_GRAPH_MONTHS - 1 - i));

		return {
			month: month.getTime(),
			count: reports.filter((report) =>
				isSameMonth(databaseTimestampToDate(report.createdAt), month),
			).length,
		};
	});
}
