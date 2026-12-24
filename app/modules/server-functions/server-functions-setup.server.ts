/**
 * Runs before any server function is dispatched. Makes mutations single-flight: a mutation called inside a
 * Solid `action` has the router rerun the root queries and the preloads of the page the client shows next (the one it was called
 * from, or its redirect's target) and folds the `query` results its revalidation keys name into its response.
 * Also raises the request body limit (1 MiB by default) to fit the forms submitting images, and keeps the answers
 * plain JSON (see `plain-json.server.ts`).
 */
import { createFlightDataCollector } from "@solidjs/router/server";
import { isResponseEnvelope } from "@solidjs/web";
import { configureServerFunctionsServer } from "@solidjs/web/server-functions/server";
import { ART_FORM_MAX_BODY_BYTES } from "~/features/art/art-image";
import {
	refreshUser,
	userAsyncLocalStorage,
} from "~/features/auth/core/user-context.server";
import * as Bans from "~/features/ban/core/Bans.server";
import { NEW_POST_MAX_BODY_BYTES } from "~/features/helpdesk/helpdesk-schemas";
import { preloadRootQueries } from "~/features/layout/api/root-queries";
import { DEFAULT_MAX_BODY_BYTES } from "~/form/parse.server";
import { routes } from "~/routes";
import { plainJson } from "./plain-json.server";

const collectFlightData = createFlightDataCollector({
	routes,
	rootPreload: preloadRootQueries,
});

configureServerFunctionsServer({
	bodySizeLimit: Math.max(
		DEFAULT_MAX_BODY_BYTES,
		ART_FORM_MAX_BODY_BYTES,
		NEW_POST_MAX_BODY_BYTES,
	),
	collectFlightData: async (event, outcome) => {
		// the page the data is for is the caller's claim, and the queries run past the middleware keeping a banned user
		// on the pages open to them: their client reads what the mutation names itself
		const userId = userAsyncLocalStorage.getStore()?.user?.id;
		if (userId && Bans.isBanned(userId)) return undefined;

		await refreshUser();

		return settledFlightData(await collectFlightData(event, outcome));
	},
	transformResult: (_event, result, { thrown }) =>
		thrown ? result : plainAnswer(result),
	// a query called while a document renders or a mutation collects its flight data
	transformDirectResult: (value) => plainJson(value),
});

/**
 * The collected queries' results themselves, which travel as plain JSON where their promises would not. A query that
 * threw is left out: its client reads it itself, and follows the redirect it might be.
 */
async function settledFlightData(
	collected: Awaited<ReturnType<typeof collectFlightData>>,
) {
	if (!collected) return undefined;

	const entries = Object.entries(collected);
	const results = await Promise.allSettled(entries.map(([, read]) => read));

	const settled: Record<string, unknown> = {};
	for (const [i, result] of results.entries()) {
		if (result.status === "rejected" || result.value === undefined) continue;
		if (result.value instanceof Response) continue;

		settled[entries[i][0]] = result.value;
	}

	return Object.keys(settled).length > 0 ? settled : undefined;
}

function plainAnswer(result: unknown) {
	if (!isResponseEnvelope(result)) return plainJson(result);

	result.value = plainJson(result.value);

	return result;
}
