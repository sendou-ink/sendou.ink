/**
 * Runs before any server function is dispatched. Makes mutations single-flight: a mutation called inside a
 * Solid `action` has the router rerun the preloads of the page the client shows next (the one it was called
 * from, or its redirect's target) and folds the `query` results its revalidation keys name into its response.
 */
import { createFlightDataCollector } from "@solidjs/router/server";
import { configureServerFunctionsServer } from "@solidjs/web/server-functions/server";
import { routes } from "~/routes";

configureServerFunctionsServer({
	collectFlightData: createFlightDataCollector({ routes }),
});
