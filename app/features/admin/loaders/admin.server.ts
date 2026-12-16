import {
	getRealUserId,
	getUser,
	isImpersonating,
	requireUser,
} from "~/features/auth/core/user.server";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import * as HelpdeskInbox from "~/features/helpdesk/HelpdeskInbox.server";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as SQMatchRepository from "~/features/sendouq-match/SQMatchRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import * as UserReportRepository from "~/features/user-report/UserReportRepository.server";
import { isAdmin, isDev, isStaff } from "~/modules/permissions/utils";
import { databaseTimestampToDate } from "~/utils/dates";
import type { LoaderFunctionArgs } from "~/utils/http";
import type { SerializeFrom } from "~/utils/remix";
import { forbidden, paginate } from "~/utils/remix.server";
import { normalizeFriendCode } from "~/utils/schema";
import {
	ADMIN_MODERATION_RECENT_LIMIT,
	ADMIN_MODERATION_TOP_USERS_LIMIT,
	MOD_ACTION_LOG_PAGE_SIZE,
} from "../admin-constants";
import { adminSearchParams } from "../admin-search-params";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "../core/dev-controls";
import * as ModLogPeriod from "../core/ModLogPeriod";
import * as ModActionLogRepository from "../ModActionLogRepository.server";

export type AdminLoaderData = SerializeFrom<typeof loader>;

export const loader = async ({ request, url }: LoaderFunctionArgs) => {
	if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
		const user = requireUser();
		const realUserId = await getRealUserId(request);
		const userToCheck =
			realUserId && realUserId !== user.id ? { id: realUserId } : user;

		if (!isAdmin(userToCheck) && !isStaff(userToCheck) && !isDev(userToCheck)) {
			forbidden();
		}
	}

	const { tab, friendCode, chatCustomImage, modLogMonth, modLogPage } =
		adminSearchParams.parse(request);
	const user = getUser();
	const isStaffUser = Boolean(user?.roles.includes("STAFF"));
	const inbox =
		user && isStaffUser
			? await HelpdeskInbox.load({
					request,
					url,
					user,
					tournamentId: null,
					isShown: tab === "HELPDESK",
				})
			: null;
	const season = Seasons.currentOrPrevious()?.nth ?? null;

	return {
		inbox,
		chatRooms: inbox?.chatRooms ?? [],
		images: isStaffUser
			? {
					unvalidated: await ImageRepository.findAllUnvalidated(),
					unvalidatedCount: await ImageRepository.countAllUnvalidated(),
				}
			: null,
		cancels: isStaffUser
			? {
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
				}
			: null,
		reports: isStaffUser
			? {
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
				}
			: null,
		modLog: isStaffUser
			? await loadModLog({ url, month: modLogMonth, page: modLogPage })
			: null,
		isImpersonating: await isImpersonating(request),
		friendCodeSearch: friendCode
			? await searchByFriendCode(normalizeFriendCode(friendCode))
			: null,
		chatCustomImage:
			chatCustomImage !== null && user?.roles.includes("STAFF")
				? ((await ChatCustomImageRepository.findByIdWithOwner(
						chatCustomImage,
					)) ?? null)
				: null,
	};
};

async function loadModLog({
	url,
	month,
	page,
}: {
	url: URL;
	month: string | null;
	page: number;
}) {
	const now = new Date();
	const timezone = getViewerTimezone() ?? "UTC";
	const period = ModLogPeriod.range({ month, now, timezone });
	const earliestCreatedAt =
		await ModActionLogRepository.findEarliestCreatedAt();

	const pagination = paginate({
		url,
		page,
		pageSize: MOD_ACTION_LOG_PAGE_SIZE,
		totalCount: await ModActionLogRepository.countByPeriod(period),
		param: "modLogPage",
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
}

async function searchByFriendCode(friendCode: string) {
	return {
		friendCode,
		users: await UserRepository.findByFriendCode(friendCode),
	};
}
