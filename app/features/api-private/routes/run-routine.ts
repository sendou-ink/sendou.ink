import * as v from "valibot";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { badRequest } from "~/utils/http-errors.server";

const runRoutineSchema = v.object({
	name: v.string(),
});

export const POST = defineHandler(
	{ body: runRoutineSchema },
	async ({ body }) => {
		if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
			badRequest();
		}

		const {
			everyHourAt00,
			everyHourAt30,
			daily,
			dailyAt15,
			everyTenMinutes,
			everyTwoMinutes,
		} = await import("~/routines/list.server");
		const routine = [
			...everyHourAt00,
			...everyHourAt30,
			...daily,
			...dailyAt15,
			...everyTenMinutes,
			...everyTwoMinutes,
		].find((candidate) => candidate.name === body.name);

		if (!routine) {
			throw new Response(`Unknown routine: ${body.name}`, { status: 400 });
		}

		await routine.run();

		return Response.json(null);
	},
);
