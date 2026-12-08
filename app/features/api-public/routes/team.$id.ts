import type { LoaderFunctionArgs } from "react-router";
import { db } from "~/db/sql";
import { concatUserSubmittedImagePrefix } from "~/utils/kysely.server";
import { notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import { SENDOU_INK_BASE_URL, teamPage } from "~/utils/urls";
import type { GetTeamResponse } from "../schema";

export const loader = async ({ params }: LoaderFunctionArgs) => {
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
