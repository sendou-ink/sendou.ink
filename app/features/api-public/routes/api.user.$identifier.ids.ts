import type { NotNull } from "kysely";
import * as v from "valibot";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import { userByIdentifierQuery } from "~/utils/kysely.server";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetUserIdsResponse } from "../schema";

export const middleware = publicApiMiddleware;

const paramsSchema = v.object({
	identifier: v.string(),
});

export const GET = async ({ params }: HandlerArgs) => {
	const { identifier } = parseParams({ params, schema: paramsSchema });

	const user = notFoundIfNullish(
		await userByIdentifierQuery(identifier)
			.select(["User.discordId", "User.customUrl"])
			.where("User.isPlaceholder", "=", 0)
			.$narrowType<{ discordId: NotNull }>()
			.executeTakeFirst(),
	);

	const result: GetUserIdsResponse = {
		id: user.id,
		discordId: user.discordId,
		customUrl: user.customUrl,
	};

	return Response.json(result);
};
