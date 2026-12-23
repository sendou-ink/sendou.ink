import type { LogEvent } from "kysely";
import type { MiddlewareFunction } from "~/utils/http";
import * as RequestLog from "./core/RequestLog.server";
import * as ServerConsole from "./core/ServerConsole.server";
import * as ServerFunctionCalls from "./core/ServerFunctionCalls.server";
import * as SlowLoaders from "./core/SlowLoaders.server";
import * as SlowMutations from "./core/SlowMutations.server";

export interface DevToolsServerHooks {
	/** Records each request's database queries and the server's console errors, and delays GET requests and mutations while "Slow loaders" or "Slow mutations" is on. */
	middleware: MiddlewareFunction<Response>;
	/** Records a query against the request being handled, from the database's log hook. */
	recordQuery: (event: LogEvent) => void;
}

/**
 * Everything the server calls in the dev tools. Production builds resolve this module to
 * `dev-tools-server-hooks.stub.ts` (`vite.config.ts`), so `null` there and none of the dev tools bundled.
 * Server function calls are logged as the page they were made from, labelled with their function.
 */
export const devToolsServerHooks: DevToolsServerHooks | null = {
	middleware: async ({ request }, next) => {
		ServerConsole.install();
		await SlowLoaders.delay(request);
		await SlowMutations.delay(request);

		return RequestLog.track(
			request,
			next,
			ServerFunctionCalls.describe(request),
		);
	},
	recordQuery: RequestLog.recordQuery,
};
