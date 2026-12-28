"use server";

import { getRequestEvent, reload } from "@solidjs/web";
import { requireDevTools } from "~/features/dev-tools/dev-tools-utils.server";
import { definePublicMutation } from "~/form/mutation.server";
import { fetchWithTimeout } from "~/utils/fetch";
import { stageMinimapImageUrlWithEnding } from "~/utils/urls";
import * as PlanMap from "../core/PlanMap";
import { exportCutout, writeCallouts } from "../plans-map-files.server";
import { saveCalloutsSchema, saveCutoutSchema } from "../plans-schemas";
import * as queries from "./plans-queries";

/** Cuts the maps out of their renders with the settings and writes both into the checkout. */
export const saveCutout = definePublicMutation(
	saveCutoutSchema,
	async ({ keys, settings }) => {
		requireDevTools(getRequestEvent()!.request);

		for (const key of keys) {
			await exportCutout({ key, render: await fetchRender(key), settings });
		}

		return reload({ revalidate: [queries.mapToolFiles.key] });
	},
);

export const saveCallouts = definePublicMutation(
	saveCalloutsSchema,
	async ({ stageId, callouts }) => {
		requireDevTools(getRequestEvent()!.request);

		writeCallouts(stageId, callouts);

		return reload({ revalidate: [queries.mapToolFiles.key] });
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
