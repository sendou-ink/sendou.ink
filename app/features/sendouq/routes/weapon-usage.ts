import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import type { SerializeFrom } from "~/utils/remix";
import { badRequest, badRequestIfFalsy } from "~/utils/remix.server";
import { weaponUsageSearchParams } from "../q-search-params";

export type WeaponUsageResponse = SerializeFrom<typeof GET>;

export const GET = async ({ request }: HandlerArgs) => {
	const params = weaponUsageSearchParams.parse(request);

	const userId = badRequestIfFalsy(params.userId);
	const modeShort = badRequestIfFalsy(params.modeShort);
	// season 0 and stageId 0 are valid values that badRequestIfFalsy would reject
	if (typeof params.season !== "number" || typeof params.stageId !== "number") {
		badRequest();
	}

	return {
		usage: await ReportedWeaponRepository.findAllWeaponUsageStats({
			mode: modeShort,
			season: params.season,
			stageId: params.stageId,
			userId,
		}),
	};
};
