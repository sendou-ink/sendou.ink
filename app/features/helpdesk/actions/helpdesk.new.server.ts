import { redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import { defineAction } from "~/form/define-action.server";
import { errorToastIfFalsy } from "~/utils/remix.server";
import * as HelpdeskCategory from "../core/HelpdeskCategory";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as HelpdeskInbox from "../HelpdeskInbox.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import * as HelpdeskSupporterWebhook from "../HelpdeskSupporterWebhook.server";
import { uploadPostImages } from "../helpdesk-images.server";
import {
	NEW_POST_MAX_BODY_BYTES,
	newSitePostSchema,
} from "../helpdesk-schemas";
import { helpdeskPostPage } from "../helpdesk-urls";

export const action = defineAction(
	{ body: newSitePostSchema, maxBodyBytes: NEW_POST_MAX_BODY_BYTES },
	async ({ body }) => {
		const user = requireUser();

		const blockReason = HelpdeskPost.newPostBlockReason({
			openPostCount: await HelpdeskRepository.countOpenByAuthorId({
				authorId: user.id,
				tournamentId: null,
			}),
			recentPostCount: await HelpdeskRepository.countRecentByAuthorId(user.id),
		});
		errorToastIfFalsy(
			blockReason !== "TOO_MANY_OPEN",
			"You already have the maximum number of open requests",
		);
		errorToastIfFalsy(!blockReason, `Can't open a request (${blockReason})`);
		errorToastIfFalsy(
			body.category !== "BAN_APPEAL" || Bans.isBanned(user.id),
			"Only a suspended user can appeal",
		);
		errorToastIfFalsy(
			body.category !== "MERGE_ACCOUNTS" || body.oldUser !== user.id,
			"Pick the account you used before, not the one you are logged in with",
		);

		const { images, ...request } = HelpdeskCategory.splitRequest(body);
		const { id: postId } = await HelpdeskRepository.insert({
			...request,
			imageUrls: await uploadPostImages(images),
			authorId: user.id,
			tournamentId: null,
			tournamentTeamId: null,
		});
		HelpdeskInbox.notifyChanged({ tournamentId: null });
		if (user.roles.includes("SUPPORTER")) {
			await HelpdeskSupporterWebhook.sendNewPost({
				post: {
					id: postId,
					category: request.category,
					message: request.message,
					fields: request.fields,
					imageCount: images.length,
				},
				requester: user,
			});
		}

		return redirect(helpdeskPostPage(postId));
	},
);
