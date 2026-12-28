import {
	defineHandler,
	type HandlerArgs,
} from "~/modules/resource-routes/resource-route-handler.server";
import * as RequestLog from "../core/RequestLog.server";
import { requireDevTools } from "../dev-tools-utils.server";

export type DevRequestsResponse = ReturnType<typeof GET>;

export const GET = ({ request }: HandlerArgs) => {
	requireDevTools(request);

	return { requests: RequestLog.recent().map(RequestLog.summary) };
};

export const POST = defineHandler(async ({ request }) => {
	requireDevTools(request);

	RequestLog.clear();

	return null;
});
