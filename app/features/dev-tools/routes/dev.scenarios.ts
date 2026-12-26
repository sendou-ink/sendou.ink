import { refreshCaches } from "~/features/api-private/core/refresh-caches.server";
import {
	defineHandler,
	type HandlerArgs,
} from "~/modules/resource-routes/resource-route-handler.server";
import { notFound } from "~/utils/http-errors.server";
import * as Scenarios from "../core/Scenarios.server";
import { runScenarioSchema } from "../dev-tools-schemas";
import { logInAsUrl } from "../dev-tools-urls";
import { requireDevTools } from "../dev-tools-utils.server";

export type DevScenariosResponse = ReturnType<typeof GET>;
export type DevScenarioRunResponse = Awaited<ReturnType<typeof POST>>;

export const GET = ({ request }: HandlerArgs) => {
	requireDevTools(request);

	return { scenarios: Scenarios.list() };
};

export const POST = defineHandler(
	{ body: runScenarioSchema },
	async ({ request, body }) => {
		requireDevTools(request);

		const outcome = await Scenarios.run(body.scenarioId, body.params);
		if (outcome.status === "unknown-scenario") notFound();
		if (outcome.status === "invalid-params") {
			throw Response.json({ error: outcome.message }, { status: 400 });
		}

		await refreshCaches();

		const { result } = outcome;
		return {
			...result,
			logInUrl: logInAsUrl({ userId: result.userId, returnTo: result.path }),
		};
	},
);
