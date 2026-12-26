import * as v from "valibot";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import * as Seasons from "~/features/mmr/core/Seasons";
import { DANGEROUS_setVotingActiveOverride } from "~/features/plus-voting/core/voting-time";
import * as PresenceStore from "~/features/presence/core/PresenceStore.server";
import { clearStationNotifications } from "~/features/tournament-stations/core/stationNotifications.server";
import * as VoicePresence from "~/features/voice/core/VoicePresence.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { badRequest } from "~/utils/http-errors.server";
import { refreshCaches } from "../core/refresh-caches.server";

const refreshCachesSchema = v.object({
	resetDevOverrides: v.optional(v.string()),
});

export const POST = defineHandler(
	{ body: refreshCachesSchema },
	async ({ body }) => {
		if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
			badRequest();
		}

		// only the start of an e2e test asks for this. mid-test cache flushes must
		// leave what the running test set up alone
		if (body.resetDevOverrides === "true") {
			Seasons.DANGEROUS_setSeasonEndedOverride(false);
			DANGEROUS_setVotingActiveOverride(false);
			VoicePresence.clearAll();
			PresenceStore.clear();
			clearStationNotifications();
		}

		await refreshCaches();

		return Response.json(null);
	},
);
