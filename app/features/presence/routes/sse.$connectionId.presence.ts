import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as SseConnections from "~/features/events/core/SseConnections.server";
import { defineAction } from "~/form/define-action.server";
import { notFound } from "~/utils/remix.server";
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

export const action = defineAction(
	{ params: paramsSchema, body: watchedSchema, onInvalidBody: "badRequest" },
	async ({ params: { connectionId }, body, request }) => {
		if (request.method !== "PUT") {
			throw new Response(null, { status: 405 });
		}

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
