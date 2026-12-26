import * as v from "valibot";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { DANGEROUS_setVotingActiveOverride } from "~/features/plus-voting/core/voting-time";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { badRequest } from "~/utils/http-errors.server";

const setPlusVotingActiveSchema = v.object({
	active: v.optional(v.string()),
});

export const POST = defineHandler(
	{ body: setPlusVotingActiveSchema },
	async ({ body }) => {
		if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
			badRequest();
		}

		DANGEROUS_setVotingActiveOverride(body.active === "true");

		return Response.json(null);
	},
);
