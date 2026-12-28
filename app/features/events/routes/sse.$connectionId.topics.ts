import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { forbidden, notFound } from "~/utils/http-errors.server";
import * as SseConnections from "../core/SseConnections.server";
import * as TopicAccess from "../core/TopicAccess.server";

const paramsSchema = v.object({ connectionId: v.string() });

const topicsSchema = v.object({
	topics: v.pipe(
		v.array(v.pipe(v.string(), v.maxLength(100))),
		v.maxLength(50),
	),
});

export const PUT = defineHandler(
	{ params: paramsSchema, body: topicsSchema },
	async ({ params: { connectionId }, body }) => {
		const user = requireUser();

		if (!(await TopicAccess.canSubscribeToAll(user.id, body.topics))) {
			forbidden();
		}

		const replaced = SseConnections.replaceTopics(
			connectionId,
			user.id,
			body.topics,
		);
		if (!replaced) {
			notFound();
		}

		return null;
	},
);
