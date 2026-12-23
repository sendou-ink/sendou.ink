import * as AdminRepository from "~/features/admin/AdminRepository.server";
import * as ModActionLogRepository from "~/features/admin/ModActionLogRepository.server";
import { requireUser } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import { requireSendableCustomImages } from "~/features/chat/custom-chat-image.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineAction } from "~/form/define-action.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { errorToastIfFalsy, notFoundIfNullish } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import { assertUnreachable } from "~/utils/types";
import * as HelpdeskInbox from "../HelpdeskInbox.server";
import * as HelpdeskNotifications from "../HelpdeskNotifications.server";
import * as HelpdeskOneClick from "../HelpdeskOneClick.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import * as HelpdeskThread from "../HelpdeskThread.server";
import { HELPDESK_POST } from "../helpdesk-constants";
import { uploadPostImages } from "../helpdesk-images.server";
import {
	helpdeskPostActionSchema,
	NEW_POST_MAX_BODY_BYTES,
} from "../helpdesk-schemas";

export const action = defineAction(
	{
		params: idObject,
		body: helpdeskPostActionSchema,
		maxBodyBytes: NEW_POST_MAX_BODY_BYTES,
	},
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
			case "ADD_IMAGES": {
				requirePermission(post, "ADD_IMAGES");
				errorToastIfFalsy(
					post.images.length + body.images.length <=
						HELPDESK_POST.IMAGES_MAX_COUNT,
					`A request can have up to ${HELPDESK_POST.IMAGES_MAX_COUNT} images`,
				);

				await HelpdeskRepository.insertImages({
					postId: post.id,
					submitterUserId: requireUser().id,
					imageUrls: await uploadPostImages(body.images),
				});
				await HelpdeskThread.announceStatusChange(
					post,
					"HELPDESK_IMAGES_ADDED",
				);
				break;
			}
			case "ADD_FIRST_NOTE": {
				requirePermission(post, "HANDLE");
				errorToastIfFalsy(
					post.resolvedAt === null,
					"The request is resolved, reopen it to add notes",
				);
				await requireSendableCustomImages(body.contents);

				await HelpdeskThread.addFirstNote({
					post,
					contents: body.contents,
					publicId: body.publicId,
				});
				break;
			}
			case "ASSIGN_TO_ME": {
				requirePermission(post, "ANSWER");
				const assigned = await HelpdeskRepository.assign({
					id: post.id,
					userId: requireUser().id,
				});
				if (assigned) {
					await HelpdeskThread.announceStatusChange(post, "HELPDESK_ASSIGNED");
				}
				break;
			}
			case "UNASSIGN": {
				requirePermission(post, "ANSWER");
				if (await HelpdeskRepository.unassign(post.id)) {
					await HelpdeskThread.announceStatusChange(
						post,
						"HELPDESK_UNASSIGNED",
					);
				}
				break;
			}
			case "RESOLVE": {
				requirePermission(post, "ANSWER");
				const resolved = await HelpdeskRepository.resolve({
					id: post.id,
					outcome: "RESOLVED",
				});
				if (resolved) await announceResolved(post);
				break;
			}
			case "REVOKE_HELPDESK": {
				requirePermission(post, "HANDLE");
				await revokeHelpdesk(post);
				break;
			}
			case "RESOLVE_AND_REVOKE_HELPDESK": {
				requirePermission(post, "ANSWER");
				await revokeHelpdesk(post);

				if (
					await HelpdeskRepository.resolve({
						id: post.id,
						outcome: "RESOLVED",
					})
				) {
					await announceResolved(post);
				}
				break;
			}
			case "RUN_ONE_CLICK": {
				requirePermission(post, "ANSWER");
				errorToastIfFalsy(
					post.resolvedAt === null,
					"The request is already resolved",
				);

				await HelpdeskOneClick.run(post);
				if (
					await HelpdeskRepository.resolve({
						id: post.id,
						outcome: "RESOLVED",
					})
				) {
					await announceResolved(post);
				}
				break;
			}
			case "REOPEN": {
				requirePermission(post, "ANSWER");
				if (await HelpdeskRepository.reopen(post.id)) {
					await HelpdeskThread.announceStatusChange(post, "HELPDESK_REOPENED");
				}
				break;
			}
			case "ADD_PARTICIPANT": {
				requirePermission(post, "ANSWER");
				errorToastIfFalsy(
					post.resolvedAt === null,
					"The request is resolved, reopen it to add someone",
				);
				errorToastIfFalsy(
					!post.permissions.VIEW.includes(body.userId),
					"They are already in the conversation",
				);
				const [user] = await UserRepository.findAllByIds([body.userId]);
				errorToastIfFalsy(user, "User not found");

				await HelpdeskThread.addParticipant({ post, userId: user.id });
				break;
			}
			case "REMOVE_PARTICIPANT": {
				requirePermission(post, "ANSWER");
				await HelpdeskThread.removeParticipant({
					post,
					userId: body.userId,
				});
				break;
			}
			case "ESCALATE":
			case "DEESCALATE": {
				requirePermission(post, "ANSWER");
				errorToastIfFalsy(
					body._action === "DEESCALATE" || post.tournamentId === null,
					"Only site requests are escalated",
				);
				await HelpdeskRepository.updateIsEscalated({
					id: post.id,
					isEscalated: body._action === "ESCALATE",
				});
				HelpdeskInbox.notifyChanged(post);
				break;
			}
			default: {
				assertUnreachable(body);
			}
		}

		return null;
	},
);

async function revokeHelpdesk(post: {
	authorId: number;
	tournamentId: number | null;
}) {
	errorToastIfFalsy(
		post.tournamentId === null && Bans.isBanned(post.authorId),
		"The requester is not banned",
	);

	await AdminRepository.revokeHelpdeskAccess(post.authorId);
	await ModActionLogRepository.insert({
		type: "REVOKE_HELPDESK_ACCESS",
		targetUserId: post.authorId,
		metadata: null,
	});
	await Bans.refresh();
}

async function announceResolved(post: {
	id: number;
	chatRoomId: number | null;
	tournamentId: number | null;
}) {
	await HelpdeskThread.announceStatusChange(post, "HELPDESK_RESOLVED");
	await HelpdeskNotifications.notifyResolved({
		post,
		resolver: requireUser(),
	});
}
