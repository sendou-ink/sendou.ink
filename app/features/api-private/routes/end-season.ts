import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import * as Seasons from "~/features/mmr/core/Seasons";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { badRequest } from "~/utils/http-errors.server";

export const POST = defineHandler(async () => {
	if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
		badRequest();
	}

	Seasons.DANGEROUS_setSeasonEndedOverride(true);

	return Response.json(null);
});
