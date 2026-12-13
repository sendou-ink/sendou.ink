import { requireUser } from "~/features/auth/core/user.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineAction } from "~/form/define-action.server";
import { errorToastIfFalsy, notFoundIfNullish } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import * as UserReportRepository from "../UserReportRepository.server";
import { reportUserSchemaServer } from "../user-report-schemas.server";

export const action = defineAction(
	{ params: idObject, body: reportUserSchemaServer },
	async ({ params: { id: reportedUserId }, body }) => {
		const user = requireUser();

		errorToastIfFalsy(reportedUserId !== user.id, "Can't report yourself");

		notFoundIfNullish(await UserRepository.findLeanById(reportedUserId));

		await UserReportRepository.upsert({
			reportedUserId,
			reporterUserId: user.id,
			category: body.category,
			description: body.description,
			matchId: body.matchId,
		});

		return null;
	},
);
