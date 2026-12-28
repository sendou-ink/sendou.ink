"use server";

import { reload } from "@solidjs/web";
import * as adminQueries from "~/features/admin/api/admin-queries";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineFormMutation } from "~/form/mutation.server";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import * as UserReportRepository from "../UserReportRepository.server";
import { reportUserSchemaServer } from "../user-report-schemas.server";

/** Reports a user to the staff, a new report of the same user replacing the viewer's earlier one. */
export const reportUser = defineFormMutation(
	reportUserSchemaServer,
	async ({ userId, category, description, matchId }, { user }) => {
		errorToastIfFalsy(userId !== user.id, "Can't report yourself");

		notFoundIfNullish(await UserRepository.findLeanById(userId));

		await UserReportRepository.upsert({
			reportedUserId: userId,
			reporterUserId: user.id,
			category,
			description,
			matchId,
		});

		return reload({
			revalidate: [
				adminQueries.seasonReports.key,
				userPageQueries.userAdminInfo.key,
			],
		});
	},
);
