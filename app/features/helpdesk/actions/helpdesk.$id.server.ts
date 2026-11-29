import { defineAction } from "~/form/define-action.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { notFoundIfNullish } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import { assertUnreachable } from "~/utils/types";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import { helpdeskPostActionSchema } from "../helpdesk-schemas";

export const action = defineAction(
	{ params: idObject, body: helpdeskPostActionSchema },
	async ({ params: { id }, body }) => {
		const post = notFoundIfNullish(await HelpdeskRepository.findById(id));

		switch (body._action) {
			case "CANCEL": {
				requirePermission(post, "CANCEL");
				await HelpdeskRepository.resolve({ id: post.id, outcome: "CANCELED" });
				break;
			}
			default: {
				assertUnreachable(body._action);
			}
		}

		return null;
	},
);
