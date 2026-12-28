import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as SseConnections from "~/features/events/core/SseConnections.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { notFound } from "~/utils/http-errors.server";
import * as PresenceStore from "../core/PresenceStore.server";
import * as PresenceWatchers from "../core/PresenceWatchers.server";
import { PRESENCE } from "../presence-constants";
import type { PresenceStatus } from "../presence-types";

const paramsSchema = v.object({ connectionId: v.string() });

const watchedSchema = v.object({
	userIds: v.pipe(
		v.array(v.pipe(v.number(), v.integer(), v.minValue(1))),
		v.maxLength(PRESENCE.MAX_WATCHED_USERS),
	),
});

export const PUT = defineHandler(
	{ params: paramsSchema, body: watchedSchema },
	async ({ params: { connectionId }, body }) => {
		const user = requireUser();

		if (!SseConnections.isOwnedBy(connectionId, user.id)) {
			notFound();
		}

		PresenceWatchers.replace(connectionId, body.userIds);

		const statuses: Record<number, PresenceStatus> = {};
		for (const userId of body.userIds) {
			statuses[userId] = PresenceStore.statusOf(userId);
		}

		return { statuses };
	},
);
