// twin-of: dev-tools-server-hooks.server.ts@6adf47f1b001
import type { LogEvent } from "kysely";
import type { MiddlewareFunction } from "~/utils/http";
import * as RequestLog from "./core/RequestLog.server";
import * as ServerConsole from "./core/ServerConsole.server";
import * as ServerFunctionCalls from "./core/ServerFunctionCalls.server.solid";
import * as SlowLoaders from "./core/SlowLoaders.server";

export interface DevToolsServerHooks {
	/** Records each request's database queries and the server's console errors, and delays loaders while "Slow loaders" is on. */
	middleware: MiddlewareFunction<Response>;
	/** Records a query against the request being handled, from the database's log hook. */
	recordQuery: (event: LogEvent) => void;
	/** Logs an error React Router reports outside the request's async context with that request attached. */
	logRequestError: (request: Request, log: () => void) => void;
}

/**
 * Everything the server calls in the dev tools. Production builds resolve this module to
 * `dev-tools-server-hooks.stub.ts` (`vite.config.ts`), so `null` there and none of the dev tools bundled.
 * Server function calls are logged as the page they loaded or submitted from, labelled with their route.
 */
export const devToolsServerHooks: DevToolsServerHooks | null = {
	middleware: async ({ request }, next) => {
		ServerConsole.install();
		await SlowLoaders.delay(request);

		return RequestLog.track(
			request,
			next,
			ServerFunctionCalls.describe(request),
		);
	},
	recordQuery: RequestLog.recordQuery,
	logRequestError: ServerConsole.withRequest,
};
