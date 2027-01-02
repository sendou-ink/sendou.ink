import {
	defineHandler,
	type HandlerArgs,
} from "~/modules/resource-routes/resource-route-handler.server";
import * as ServerConsole from "../core/ServerConsole.server";
import { requireDevTools } from "../dev-tools-utils.server";

export type DevServerConsoleResponse = ReturnType<typeof GET>;

export const GET = ({ request }: HandlerArgs) => {
	requireDevTools(request);

	return {
		entries: ServerConsole.recent(),
		now: Temporal.Now.instant().epochMilliseconds,
	};
};

export const POST = defineHandler(async ({ request }) => {
	requireDevTools(request);

	ServerConsole.clear();

	return null;
});
