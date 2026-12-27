import { requireDevTools } from "~/features/dev-tools/dev-tools-utils.server";
import { defineAction } from "~/form/define-action.server";
import { fetchWithTimeout } from "~/utils/fetch";
import { stageMinimapImageUrlWithEnding } from "~/utils/urls";
import * as PlanMap from "../core/PlanMap";
import { exportCutout, writeCallouts } from "../plans-map-files.server";
import { mapToolActionSchema } from "../plans-schemas";

export const action = defineAction(
	{ body: mapToolActionSchema },
	async ({ request, body }) => {
		requireDevTools(request);

		switch (body._action) {
			case "SAVE_CUTOUT": {
				for (const key of body.keys) {
					await exportCutout({
						key,
						render: await fetchRender(key),
						settings: body.settings,
					});
				}
				return { saved: body.keys };
			}
			case "SAVE_CALLOUTS": {
				writeCallouts(body.stageId, body.callouts);
				return { saved: [body.stageId] };
			}
		}
	},
);

/** The map's MINI render, the same file the tool's page cut out. */
async function fetchRender(key: PlanMap.MapKey) {
	const { stageId, mode, variant } = PlanMap.parseKey(key)!;
	const response = await fetchWithTimeout(
		stageMinimapImageUrlWithEnding({
			stageId,
			mode,
			style: "MINI",
			waterLevel: variant === "lowTide" ? "down" : "up",
		}),
	);
	if (!response.ok) {
		throw new Error(`No render of ${key}: ${response.status}`);
	}

	return Buffer.from(await response.arrayBuffer());
}
