import { defineAction } from "~/form/define-action.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { errorToastIfFalsy, notFoundIfNullish } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import { assertUnreachable } from "~/utils/types";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import * as HelpdeskThread from "../HelpdeskThread.server";
import { helpdeskPostActionSchema } from "../helpdesk-schemas";

export const action = defineAction(
	{ params: idObject, body: helpdeskPostActionSchema },
	async ({ params: { id }, body }) => {
		const post = notFoundIfNullish(await HelpdeskRepository.findById(id));

		switch (body._action) {
			case "CANCEL": {
				requirePermission(post, "CANCEL");
				const canceled = await HelpdeskRepository.resolve({
					id: post.id,
					outcome: "CANCELED",
				});
				if (canceled) {
					await HelpdeskThread.announceStatusChange(post, "HELPDESK_CANCELED");
				}
				break;
			}
			case "ADD_FIRST_NOTE": {
				requirePermission(post, "HANDLE");
				errorToastIfFalsy(
					post.resolvedAt === null,
					"The request is resolved, reopen it to add notes",
				);

				await HelpdeskThread.addFirstNote({
					post,
					contents: body.contents,
					publicId: body.publicId,
				});
				break;
			}
			default: {
				assertUnreachable(body);
			}
		}

		return null;
	},
);
