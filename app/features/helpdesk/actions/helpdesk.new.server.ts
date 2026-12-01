import { redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import { defineAction } from "~/form/define-action.server";
import { errorToastIfFalsy } from "~/utils/remix.server";
import * as HelpdeskCategory from "../core/HelpdeskCategory";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as HelpdeskInbox from "../HelpdeskInbox.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import { newSitePostSchema } from "../helpdesk-schemas";
import { helpdeskPostPage } from "../helpdesk-urls";

export const action = defineAction(
	{ body: newSitePostSchema },
	async ({ body }) => {
		const user = requireUser();

		const blockReason = HelpdeskPost.newPostBlockReason({
			openPostCount: await HelpdeskRepository.countOpenByAuthorId({
				authorId: user.id,
				tournamentId: null,
			}),
		});
		errorToastIfFalsy(
			!blockReason,
			"You already have the maximum number of open requests",
		);
		errorToastIfFalsy(
			body.category !== "MERGE_ACCOUNTS" || body.oldUser !== user.id,
			"Pick the account you used before, not the one you are logged in with",
		);

		const { id: postId } = await HelpdeskRepository.insert({
			...HelpdeskCategory.splitRequest(body),
			authorId: user.id,
			tournamentId: null,
			tournamentTeamId: null,
		});
		HelpdeskInbox.notifyChanged({ tournamentId: null });

		return redirect(helpdeskPostPage(postId));
	},
);
