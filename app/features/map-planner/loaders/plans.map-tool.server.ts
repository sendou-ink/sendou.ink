import type { LoaderFunctionArgs } from "react-router";
import { requireDevTools } from "~/features/dev-tools/dev-tools-utils.server";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import * as MapCutout from "../core/MapCutout";
import * as PlanMap from "../core/PlanMap";
import { readCallouts, readCutoutSettings } from "../plans-map-files.server";

export const loader = ({ request }: LoaderFunctionArgs) => {
	requireDevTools(request);

	return {
		/** What each map's cutout settings differ from the defaults by, as saved in the checkout. */
		cutoutSettings: Object.fromEntries(
			PlanMap.allKeys().map((key) => [
				key,
				MapCutout.storedOf(readCutoutSettings(key)) ?? {},
			]),
		) as Record<PlanMap.MapKey, MapCutout.StoredSettings>,
		callouts: Object.fromEntries(
			stageIds.map((stageId) => [stageId, readCallouts(stageId)]),
		),
	};
};
