import type { LoaderFunctionArgs } from "react-router";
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
import * as UserRepository from "~/features/user-page/UserRepository.server";
import * as UserReportRepository from "~/features/user-report/UserReportRepository.server";
import { isAdmin, isDev, isStaff } from "~/modules/permissions/utils";
import type { SerializeFrom } from "~/utils/remix";
import { forbidden } from "~/utils/remix.server";
import { normalizeFriendCode } from "~/utils/schema";
import {
	ADMIN_MODERATION_RECENT_LIMIT,
	ADMIN_MODERATION_TOP_USERS_LIMIT,
} from "../admin-constants";
import { adminSearchParams } from "../admin-search-params";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "../core/dev-controls";

export type AdminLoaderData = SerializeFrom<typeof loader>;

export const loader = async ({ request }: LoaderFunctionArgs) => {
	if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
		const user = requireUser();
		const realUserId = await getRealUserId(request);
		const userToCheck =
			realUserId && realUserId !== user.id ? { id: realUserId } : user;

		if (!isAdmin(userToCheck) && !isStaff(userToCheck) && !isDev(userToCheck)) {
			forbidden();
		}
	}

	const { friendCode, chatCustomImage } = adminSearchParams.parse(request);
	const user = getUser();
	const isStaffUser = Boolean(user?.roles.includes("STAFF"));
	const inbox =
		user && isStaffUser
			? await HelpdeskInbox.load({ request, user, tournamentId: null })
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
					recent: await SQMatchRepository.findRecentFinalizedCancels(
						ADMIN_MODERATION_RECENT_LIMIT,
					),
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
		isImpersonating: await isImpersonating(request),
		friendCodeSearchUsers: friendCode
			? await UserRepository.findByFriendCode(normalizeFriendCode(friendCode))
			: [],
		chatCustomImage:
			chatCustomImage !== null && user?.roles.includes("STAFF")
				? ((await ChatCustomImageRepository.findByIdWithOwner(
						chatCustomImage,
					)) ?? null)
				: null,
	};
};
