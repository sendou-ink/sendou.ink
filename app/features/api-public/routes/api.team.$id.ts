import { db } from "~/db/sql";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import { concatUserSubmittedImagePrefix } from "~/utils/kysely.server";
import { idObject } from "~/utils/schema";
import { SENDOU_INK_BASE_URL, teamPage } from "~/utils/urls";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTeamResponse } from "../schema";

export const middleware = publicApiMiddleware;

export const GET = async ({ params }: HandlerArgs) => {
	const { id: teamId } = parseParams({ params, schema: idObject });

	const team = notFoundIfNullish(
		await db
			.selectFrom("Team")
			.leftJoin(
				"UserSubmittedImage",
				"UserSubmittedImage.id",
				"Team.avatarImgId",
			)
			.select((eb) => [
				"Team.id",
				"Team.name",
				"Team.customUrl",
				concatUserSubmittedImagePrefix(eb.ref("UserSubmittedImage.url")).as(
					"logoUrl",
				),
			])
			.where("Team.id", "=", teamId)
			.executeTakeFirst(),
	);

	const result: GetTeamResponse = {
		id: team.id,
		name: team.name,
		logoUrl: team.logoUrl,
		teamPageUrl: `${SENDOU_INK_BASE_URL}${teamPage(team.customUrl)}`,
	};

	return Response.json(result);
};
