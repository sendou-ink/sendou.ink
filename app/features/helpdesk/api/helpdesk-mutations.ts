"use server";

import { redirect, reload } from "@solidjs/web";
import * as v from "valibot";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import * as adminQueries from "~/features/admin/api/admin-queries";
import * as ModActionLogRepository from "~/features/admin/ModActionLogRepository.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { requireSendableCustomImages } from "~/features/chat/custom-chat-image.server";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import { isBannedByOrganization } from "~/features/tournament/tournament-utils.server";
import * as tournamentAdminQueries from "~/features/tournament-admin/api/tournament-admin-queries";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { fieldErrorsFromIssues } from "~/form/parse.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { LimitReachedError } from "~/utils/errors";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import { errorToast, errorToastIfFalsy } from "~/utils/toasts.server";
import * as HelpdeskCategory from "../core/HelpdeskCategory";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import * as HelpdeskInbox from "../HelpdeskInbox.server";
import * as HelpdeskNotifications from "../HelpdeskNotifications.server";
import * as HelpdeskOneClick from "../HelpdeskOneClick.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import * as HelpdeskSupporterWebhook from "../HelpdeskSupporterWebhook.server";
import * as HelpdeskThread from "../HelpdeskThread.server";
import * as HelpdeskTournamentWebhook from "../HelpdeskTournamentWebhook.server";
import { HELPDESK_POST } from "../helpdesk-constants";
import { uploadPostImages } from "../helpdesk-images.server";
import {
	addFirstNoteSchema,
	addParticipantSchema,
	addPostImagesSchema,
	createTournamentPostSchema,
	newSitePostSchema,
	removeParticipantSchema,
	setPostEscalatedSchema,
} from "../helpdesk-schemas";
import { newTournamentPostSchemaServer } from "../helpdesk-schemas.server";
import { helpdeskPostPage, tournamentHelpdeskPostPage } from "../helpdesk-urls";
import * as queries from "./helpdesk-queries";
import * as tournamentHelpdeskQueries from "./tournament-helpdesk-queries";

const TOO_MANY_IMAGES_ERROR = `A request can have up to ${HELPDESK_POST.IMAGES_MAX_COUNT} images`;

type PostRow = NonNullable<
	Awaited<ReturnType<typeof HelpdeskRepository.findById>>
>;

/** Whether a new request can be filed, for which the day's requests of every helpdesk count. */
const NEW_POST_KEYS = [
	queries.helpdeskNewPost.key,
	tournamentHelpdeskQueries.tournamentHelpdeskNewPost.key,
];

/** What a change to a request of the site helpdesk refreshes: its page, its requester's pages and the staff's inbox. */
const SITE_POST_KEYS = [
	queries.helpdeskPostDetails.key,
	queries.helpdeskPostChatRooms.key,
	queries.helpdeskPosts.key,
	...NEW_POST_KEYS,
	adminQueries.siteHelpdeskInbox.key,
	adminQueries.siteHelpdeskChatRooms.key,
	adminQueries.adminPage.key,
];

/** What a change to a request of a tournament's helpdesk refreshes, the count of waiting ones the tournament's navigation shows included. */
const TOURNAMENT_POST_KEYS = [
	tournamentHelpdeskQueries.tournamentHelpdeskPost.key,
	tournamentHelpdeskQueries.tournamentHelpdeskChatRooms.key,
	tournamentHelpdeskQueries.tournamentHelpdeskInbox.key,
	...NEW_POST_KEYS,
	queries.helpdeskPosts.key,
	...tournamentQueries.TOURNAMENT_LAYOUT_KEYS,
];

/** Files a request on the site helpdesk and shows it. A suspended user may file one too. */
export const createPost = defineFormMutation(
	newSitePostSchema,
	async (values, { user }) => {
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
			values.category !== "BAN_APPEAL" || Bans.isBanned(user.id),
			"Only a suspended user can appeal",
		);
		errorToastIfFalsy(
			values.category !== "MERGE_ACCOUNTS" || values.oldUser !== user.id,
			"Pick the account you used before, not the one you are logged in with",
		);

		const { images, ...request } = HelpdeskCategory.splitRequest(values);
		const { id: postId } = await insertPostWithinLimits({
			...request,
			imageUrls: await uploadPostImages(images),
			authorId: user.id,
			tournamentId: null,
			tournamentTeamId: null,
		});
		HelpdeskInbox.notifyChanged({ tournamentId: null });
		ChatSystemMessage.notifyRoomsChanged([user.id]);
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

		return redirect(helpdeskPostPage(postId), { revalidate: SITE_POST_KEYS });
	},
);

/** Files a request on a tournament's helpdesk, their team's as well for a player of one, and shows it. */
export const createTournamentPost = defineFormMutation(
	createTournamentPostSchema,
	async (values, { user }) => {
		const { tournamentId: tournamentIdValue, ...newPost } = values;
		const { tournament, tournamentId } = await tournamentFromParams(
			{ id: String(tournamentIdValue) },
			{ for: "view" },
		);

		const checked = await v.safeParseAsync(
			newTournamentPostSchemaServer({ tournament, user }),
			newPost,
		);
		if (!checked.success) {
			return fieldErrors(fieldErrorsFromIssues(checked.issues));
		}

		const settings = TournamentHelpdesk.settingsOf(tournament.ctx.settings);
		errorToastIfFalsy(settings.enabled, "The helpdesk is off");

		const blockReason = HelpdeskPost.newPostBlockReason({
			openPostCount: await HelpdeskRepository.countOpenByAuthorId({
				authorId: user.id,
				tournamentId,
			}),
			recentPostCount: await HelpdeskRepository.countRecentByAuthorId(user.id),
			isTournamentFinalized: Boolean(tournament.ctx.isFinalized),
			isBannedByOrganization: await isBannedByOrganization({
				tournament,
				userId: user.id,
			}),
		});
		errorToastIfFalsy(!blockReason, `Can't open a request (${blockReason})`);

		const team = tournament.teamMemberOfByUser(user);
		errorToastIfFalsy(
			TournamentHelpdesk.categoriesOf({ hasTeam: Boolean(team) }).includes(
				checked.output.category,
			),
			"This category isn't available",
		);
		errorToastIfFalsy(
			checked.output.category !== "ADD_PLAYER" ||
				!TournamentHelpdesk.addPlayerPageOf(tournament, user),
			"You can add players with your team's invite link",
			{ revalidate: NEW_POST_KEYS },
		);
		const { images, ...request } = HelpdeskCategory.splitRequest(
			checked.output,
		);
		const { id: postId } = await insertPostWithinLimits({
			...request,
			imageUrls: await uploadPostImages(images),
			authorId: user.id,
			tournamentId,
			tournamentTeamId: team?.id ?? null,
		});
		HelpdeskInbox.notifyChanged({ tournamentId });
		ChatSystemMessage.notifyRoomsChanged(team?.memberUserIds ?? [user.id]);
		await HelpdeskTournamentWebhook.sendNewPost({
			tournament,
			post: {
				id: postId,
				category: request.category,
				message: request.message,
				tournamentTeamId: team?.id ?? null,
			},
			requester: user,
		});

		return redirect(tournamentHelpdeskPostPage(tournamentId, postId), {
			revalidate: TOURNAMENT_POST_KEYS,
		});
	},
);

export const cancelPost = defineMutation(id, async (postId) => {
	const post = await requirePost(postId);
	requirePermission(post, "CANCEL");

	const canceled = await HelpdeskRepository.resolve({
		id: post.id,
		outcome: "CANCELED",
	});
	if (canceled) {
		await HelpdeskThread.announceStatusChange(post, "HELPDESK_CANCELED");
	}

	return reloadPost(post);
});

export const addPostImages = defineFormMutation(
	addPostImagesSchema,
	async ({ postId, images }, { user }) => {
		const post = await requirePost(postId);
		requirePermission(post, "ADD_IMAGES");
		errorToastIfFalsy(
			post.images.length + images.length <= HELPDESK_POST.IMAGES_MAX_COUNT,
			TOO_MANY_IMAGES_ERROR,
		);

		await insertImagesWithinLimit({
			postId: post.id,
			submitterUserId: user.id,
			imageUrls: await uploadPostImages(images),
		});
		await HelpdeskThread.announceStatusChange(post, "HELPDESK_IMAGES_ADDED");

		return reloadPost(post);
	},
);

/** Sends the first of the request's internal notes, creating their chat room. */
export const addFirstNote = defineMutation(
	addFirstNoteSchema,
	async ({ postId, contents, publicId }) => {
		const post = await requirePost(postId);
		requirePermission(post, "HANDLE");
		errorToastIfFalsy(
			post.resolvedAt === null,
			"The request is resolved, reopen it to add notes",
		);
		await requireSendableCustomImages(contents);

		await HelpdeskThread.addFirstNote({ post, contents, publicId });

		return reloadPost(post);
	},
);

/** Assigns the request to the user, whoever had it before. */
export const assignPost = defineMutation(id, async (postId, { user }) => {
	const post = await requireAnswerablePost(postId);

	const assigned = await HelpdeskRepository.assign({
		id: post.id,
		userId: user.id,
	});
	if (assigned) {
		await HelpdeskThread.announceStatusChange(post, "HELPDESK_ASSIGNED");
	}

	return reloadPost(post);
});

export const unassignPost = defineMutation(id, async (postId) => {
	const post = await requireAnswerablePost(postId);

	if (await HelpdeskRepository.unassign(post.id)) {
		await HelpdeskThread.announceStatusChange(post, "HELPDESK_UNASSIGNED");
	}

	return reloadPost(post);
});

/** Resolves the request, telling its requester. */
export const resolvePost = defineMutation(id, async (postId, { user }) => {
	const post = await requireAnswerablePost(postId);

	await resolveAs(post, user);

	return reloadPost(post);
});

/** Takes the helpdesk from the request's suspended requester for the rest of their ban. */
export const revokeHelpdesk = defineMutation(id, async (postId) => {
	const post = await requirePost(postId);
	requirePermission(post, "HANDLE");

	await revokeHelpdeskOfAuthor(post);

	return reloadPost(post, [adminQueries.modLog.key]);
});

/** {@link revokeHelpdesk} and {@link resolvePost} at once. */
export const resolvePostAndRevokeHelpdesk = defineMutation(
	id,
	async (postId, { user }) => {
		const post = await requireAnswerablePost(postId);

		await revokeHelpdeskOfAuthor(post);
		await resolveAs(post, user);

		return reloadPost(post, [adminQueries.modLog.key]);
	},
);

/** Does what the request asks for (see `HelpdeskOneClick.server.ts`) and resolves it. */
export const runOneClickAction = defineMutation(
	id,
	async (postId, { user }) => {
		const post = await requireAnswerablePost(postId);
		errorToastIfFalsy(
			post.resolvedAt === null,
			"The request is already resolved",
		);

		await HelpdeskOneClick.run(post);
		await resolveAs(post, user);

		// a site action changes a user (their roles, friend code or player), who is shown all over the site
		if (post.tournamentId === null) return reload();

		return reloadPost(post, [
			tournamentAdminQueries.tournamentAdminTeams.key,
			tournamentAdminQueries.tournamentAdminRegistration.key,
			tournamentAdminQueries.tournamentAdminSeeds.key,
			tournamentAdminQueries.tournamentAuditLog.key,
			...tournamentQueries.TOURNAMENT_ROSTER_KEYS,
		]);
	},
);

export const reopenPost = defineMutation(id, async (postId) => {
	const post = await requireAnswerablePost(postId);

	if (await HelpdeskRepository.reopen(post.id)) {
		await HelpdeskThread.announceStatusChange(post, "HELPDESK_REOPENED");
	}

	return reloadPost(post);
});

/** Adds a user to the request's thread, who reads and writes in it like its requester from then on. */
export const addParticipant = defineFormMutation(
	addParticipantSchema,
	async ({ postId, userId }) => {
		const post = await requireAnswerablePost(postId);
		errorToastIfFalsy(
			post.resolvedAt === null,
			"The request is resolved, reopen it to add someone",
		);
		errorToastIfFalsy(
			!post.permissions.VIEW.includes(userId),
			"They are already in the conversation",
		);
		const [user] = await UserRepository.findAllByIds([userId]);
		errorToastIfFalsy(user, "User not found");

		await HelpdeskThread.addParticipant({ post, userId: user.id });

		return reloadPost(post);
	},
);

/** Takes a user {@link addParticipant} added out of the thread again. */
export const removeParticipant = defineMutation(
	removeParticipantSchema,
	async ({ postId, userId }) => {
		const post = await requireAnswerablePost(postId);

		await HelpdeskThread.removeParticipant({ post, userId });

		return reloadPost(post);
	},
);

/** Hands a request of the site helpdesk to the admin, or back to the staff. */
export const setPostEscalated = defineMutation(
	setPostEscalatedSchema,
	async ({ postId, isEscalated }) => {
		const post = await requireAnswerablePost(postId);
		errorToastIfFalsy(
			!isEscalated || post.tournamentId === null,
			"Only site requests are escalated",
		);

		await HelpdeskRepository.updateIsEscalated({ id: post.id, isEscalated });
		HelpdeskInbox.notifyChanged(post);

		return reloadPost(post);
	},
);

/** Files the post unless requests sent at the same time already took the author's last free one. */
async function insertPostWithinLimits(
	post: Omit<Parameters<typeof HelpdeskRepository.insert>[0], "enforceLimits">,
) {
	try {
		return await HelpdeskRepository.insert({ ...post, enforceLimits: true });
	} catch (error) {
		if (error instanceof LimitReachedError) {
			errorToast("You have reached the maximum number of requests");
		}
		throw error;
	}
}

/** Attaches the images unless ones sent at the same time already took the post's last free places. */
async function insertImagesWithinLimit(
	args: Parameters<typeof HelpdeskRepository.insertImages>[0],
) {
	try {
		await HelpdeskRepository.insertImages(args);
	} catch (error) {
		if (error instanceof LimitReachedError) errorToast(TOO_MANY_IMAGES_ERROR);
		throw error;
	}
}

async function requirePost(postId: number) {
	return notFoundIfNullish(await HelpdeskRepository.findById(postId));
}

async function requireAnswerablePost(postId: number) {
	const post = await requirePost(postId);
	requirePermission(post, "ANSWER");

	return post;
}

function reloadPost(
	post: { tournamentId: number | null },
	otherKeys: string[] = [],
) {
	return reload({
		revalidate: [
			...(post.tournamentId === null ? SITE_POST_KEYS : TOURNAMENT_POST_KEYS),
			...otherKeys,
		],
	});
}

async function resolveAs(
	post: PostRow,
	resolver: Parameters<
		typeof HelpdeskNotifications.notifyResolved
	>[0]["resolver"],
) {
	const resolved = await HelpdeskRepository.resolve({
		id: post.id,
		outcome: "RESOLVED",
	});
	if (!resolved) return;

	await HelpdeskThread.announceStatusChange(post, "HELPDESK_RESOLVED");
	await HelpdeskNotifications.notifyResolved({ post, resolver });
}

async function revokeHelpdeskOfAuthor(post: {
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
