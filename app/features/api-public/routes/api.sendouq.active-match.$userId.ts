import * as v from "valibot";
import { SendouQ } from "~/features/sendouq/core/SendouQ.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { parseParams } from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetUsersActiveSendouqMatchResponse } from "../schema";

export const middleware = publicApiMiddleware;

const paramsSchema = v.object({
	userId: id,
});

export const GET = async ({ params }: HandlerArgs) => {
	const { userId } = parseParams({
		params,
		schema: paramsSchema,
	});

	const current = SendouQ.findOwnGroup(userId);

	const result: GetUsersActiveSendouqMatchResponse = {
		matchId: current?.matchId ?? null,
	};

	return Response.json(result);
};
