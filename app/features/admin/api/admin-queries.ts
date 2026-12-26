import { query } from "@solidjs/router";
import { getRequestEvent } from "@solidjs/web";
import * as v from "valibot";
import {
	getRealUserId,
	getUser,
	isImpersonating,
	requireUser,
} from "~/features/auth/core/user.server";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import * as HelpdeskInbox from "~/features/helpdesk/HelpdeskInbox.server";
import {
	helpdeskInboxSearchParams,
	helpdeskInboxSearchParamsSchema,
} from "~/features/helpdesk/helpdesk-search-params";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as SQMatchRepository from "~/features/sendouq-match/SQMatchRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import * as UserReportRepository from "~/features/user-report/UserReportRepository.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { isAdmin, isDev, isStaff } from "~/modules/permissions/utils";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { databaseTimestampToDate } from "~/utils/dates";
import { forbidden, notFound } from "~/utils/http-errors.server";
import { paginateQuery } from "~/utils/pagination.server";
import { id, normalizeFriendCode } from "~/utils/schema";
import type { NoArgsQueryData } from "~/utils/types";
import { ADMIN_PAGE } from "~/utils/urls";
import {
	ADMIN_MODERATION_RECENT_LIMIT,
	ADMIN_MODERATION_TOP_USERS_LIMIT,
	MOD_ACTION_LOG_PAGE_SIZE,
} from "../admin-constants";
import {
	adminSearchParams,
	adminSearchParamsSchema,
} from "../admin-search-params";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "../core/dev-controls";
import * as ModLogPeriod from "../core/ModLogPeriod";
import * as ExternalStreamRepository from "../ExternalStreamRepository.server";
import * as ModActionLogRepository from "../ModActionLogRepository.server";

export type SeasonCancelsData = NonNullable<
	NoArgsQueryData<typeof seasonCancels>
>;

export type SeasonReportsData = NonNullable<
	NoArgsQueryData<typeof seasonReports>
>;

export type ModLogData = NonNullable<Awaited<ReturnType<typeof modLog>>>;

export type ChatCustomImageData = NonNullable<
	Awaited<ReturnType<typeof chatCustomImage>>
>;

/**
 * What `/admin` shows whichever its tab. Throws for a viewer who may not open the page: neither staff, a developer nor
 * one of them impersonating someone.
 */
export const adminPage = query(async () => {
	"use server";

	await requireAdminPageAccess();
	const staffUser = getStaffUser();

	return {
		isImpersonating: await isImpersonating(getRequestEvent()!.request),
		/** What waits for staff, shown on the tabs. `null` for a viewer who isn't staff. */
		counts: staffUser
			? {
					openHelpdeskPosts: await HelpdeskInbox.openCountOfSite(),
					unvalidatedImages: await ImageRepository.countAllUnvalidated(),
				}
			: null,
	};
}, "adminPage");

/**
 * The site helpdesk's inbox for staff, `null` for others, see `HelpdeskInbox.load` for when it redirects.
 * `adminParams` are the page's other search params, which a redirect keeps.
 */
export const siteHelpdeskInbox = query(
	async (
		inboxParams: SearchParamsValues<typeof helpdeskInboxSearchParams.shape>,
		adminParams: SearchParamsValues<typeof adminSearchParams.shape>,
	) => {
		"use server";

		const parsedInboxParams = v.safeParse(
			helpdeskInboxSearchParamsSchema,
			inboxParams,
		);
		const parsedAdminParams = v.safeParse(adminSearchParamsSchema, adminParams);
		if (!parsedInboxParams.success || !parsedAdminParams.success) notFound();

		const user = getStaffUser();
		if (!user) return null;

		return HelpdeskInbox.load({
			request: getRequestEvent()!.request,
			url: new URL(
				helpdeskInboxSearchParams.href(
					adminSearchParams.href(ADMIN_PAGE, parsedAdminParams.output),
					parsedInboxParams.output,
				),
				"http://localhost",
			),
			user,
			tournamentId: null,
		});
	},
	"siteHelpdeskInbox",
);

/** The chat rooms of the post shown beside the site helpdesk's inbox, for the chat. None when there is no such post. */
export const siteHelpdeskChatRooms = query(async (postId: number | null) => {
	"use server";

	const parsedPostId = v.safeParse(id, postId);
	const user = getStaffUser();
	if (!parsedPostId.success || !user) return [];

	return HelpdeskInbox.chatRoomsOf({
		postId: parsedPostId.output,
		user,
		tournamentId: null,
	});
}, "siteHelpdeskChatRooms");

/** The season's most nominated users in SendouQ cancels and the latest cancels, `null` for a viewer who isn't staff. */
export const seasonCancels = query(async () => {
	"use server";

	if (!getStaffUser()) return null;

	const season = Seasons.currentOrPrevious()?.nth ?? null;

	return {
		season,
		topUsers:
			season === null
				? []
				: await SQMatchRepository.findTopCancelNominatedUsers({
						season,
						limit: ADMIN_MODERATION_TOP_USERS_LIMIT,
					}),
		recent: await SQMatchRepository.findRecentFinalizedCancels({
			limit: ADMIN_MODERATION_RECENT_LIMIT,
		}),
	};
}, "seasonCancels");

/** The season's most reported users and the latest reports, `null` for a viewer who isn't staff. */
export const seasonReports = query(async () => {
	"use server";

	if (!getStaffUser()) return null;

	const season = Seasons.currentOrPrevious()?.nth ?? null;

	return {
		season,
		topUsers:
			season === null
				? []
				: await UserReportRepository.findTopReportedUsers({
						season,
						limit: ADMIN_MODERATION_TOP_USERS_LIMIT,
					}),
		recent: await UserReportRepository.findRecent(
			ADMIN_MODERATION_RECENT_LIMIT,
		),
	};
}, "seasonReports");

/**
 * One page of the mod log of a month (`YYYY-MM`, `null` = the last 30 days), with the months to pick from. `null` for a
 * viewer who isn't staff. A page past the last redirects to the last.
 */
export const modLog = query(
	async ({ month, page }: { month: string | null; page: number }) => {
		"use server";

		const parsedParams = v.safeParse(modLogParamsSchema, { month, page });
		if (!parsedParams.success) notFound();

		if (!getStaffUser()) return null;

		const now = new Date();
		const timezone = getViewerTimezone() ?? "UTC";
		const period = ModLogPeriod.range({
			month: parsedParams.output.month,
			now,
			timezone,
		});
		const earliestCreatedAt =
			await ModActionLogRepository.findEarliestCreatedAt();

		const pagination = paginateQuery({
			page: parsedParams.output.page,
			pageSize: MOD_ACTION_LOG_PAGE_SIZE,
			totalCount: await ModActionLogRepository.countByPeriod(period),
			pageHref: (lastPage) =>
				adminSearchParams.href(ADMIN_PAGE, {
					tab: "MOD_LOG",
					modLogMonth: parsedParams.output.month,
					modLogPage: lastPage,
				}),
		});

		return {
			months: ModLogPeriod.months({
				earliest: earliestCreatedAt
					? databaseTimestampToDate(earliestCreatedAt)
					: null,
				now,
				timezone,
			}),
			entries: await ModActionLogRepository.findByPeriod({
				period,
				limit: MOD_ACTION_LOG_PAGE_SIZE,
				offset: (pagination.currentPage - 1) * MOD_ACTION_LOG_PAGE_SIZE,
			}),
			...pagination,
		};
	},
	"modLog",
);

/** The users who have or had the friend code, for whoever may open `/admin`. */
export const usersByFriendCode = query(async (friendCode: string) => {
	"use server";

	await requireAdminPageAccess();

	const parsedFriendCode = v.safeParse(friendCodeSchema, friendCode);
	if (!parsedFriendCode.success) notFound();

	const normalized = normalizeFriendCode(parsedFriendCode.output);

	return {
		friendCode: normalized,
		users: await UserRepository.findByFriendCode(normalized),
	};
}, "usersByFriendCode");

/** A custom chat sticker or emote with its owner, `null` when there is none with the id or the viewer isn't staff. */
export const chatCustomImage = query(async (customImageId: number) => {
	"use server";

	const parsedId = v.safeParse(id, customImageId);
	if (!parsedId.success) notFound();

	if (!getStaffUser()) return null;

	return (
		(await ChatCustomImageRepository.findByIdWithOwner(parsedId.output)) ?? null
	);
}, "chatCustomImage");

/** The streams outside the site the admin has put in the sidebar. */
export const externalStreams = query(async () => {
	"use server";

	requireRole("ADMIN");

	return ExternalStreamRepository.findAll();
}, "externalStreams");

const modLogParamsSchema = v.object({
	month: adminSearchParamsSchema.entries.modLogMonth,
	page: adminSearchParamsSchema.entries.modLogPage,
});

const friendCodeSchema = v.nonNullable(
	adminSearchParamsSchema.entries.friendCode,
);

function getStaffUser() {
	const user = getUser();

	return user?.roles.includes("STAFF") ? user : null;
}

async function requireAdminPageAccess() {
	if (DANGEROUS_CAN_ACCESS_DEV_CONTROLS) return;

	const user = requireUser();
	const realUserId = await getRealUserId(getRequestEvent()!.request);
	const userToCheck =
		realUserId && realUserId !== user.id ? { id: realUserId } : user;

	if (!isAdmin(userToCheck) && !isStaff(userToCheck) && !isDev(userToCheck)) {
		forbidden();
	}
}
