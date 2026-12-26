import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import { idObject } from "~/utils/schema";
import * as RequestLog from "../core/RequestLog.server";
import { requireDevTools } from "../dev-tools-utils.server";

export type DevRequestResponse = ReturnType<typeof GET>;

export const GET = ({ request, params }: HandlerArgs) => {
	requireDevTools(request);

	const { id } = parseParams({ params, schema: idObject });
	const loggedRequest = notFoundIfNullish(
		RequestLog.recent().find((candidate) => candidate.id === id),
	);

	return {
		request: loggedRequest,
		repeatedQueries: RequestLog.repeatedQueries(loggedRequest),
	};
};
