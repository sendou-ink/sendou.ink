import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { redirect } from "~/utils/http";
import { parseParams } from "~/utils/http-errors.server";
import { idObject } from "~/utils/schema";
import { tournamentSubsPage } from "~/utils/urls";

export const GET = async ({ params }: HandlerArgs) => {
	const { id: tournamentId } = parseParams({
		params,
		schema: idObject,
	});

	throw redirect(tournamentSubsPage(tournamentId));
};
