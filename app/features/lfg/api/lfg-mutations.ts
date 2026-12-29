"use server";

import { redirect, reload } from "@solidjs/web";
import type { Tables } from "~/db/tables";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { id } from "~/utils/schema";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import { LFG_PAGE } from "~/utils/urls";
import * as LFGPost from "../core/LFGPost";
import * as LFGRepository from "../LFGRepository.server";
import { lfgNewSchema } from "../lfg-schemas";
import * as queries from "./lfg-queries";

const POST_KEYS = [
	queries.lfgPosts.key,
	queries.lfgPostForm.key,
	userPageQueries.userWidgets.key,
];

/** Adds the post of the post form, or saves the edits of the one it edits, and goes to `/lfg`. */
export const savePost = defineFormMutation(
	lfgNewSchema,
	async (values, { user }) => {
		const postToEdit = values.postId
			? await findPostToEdit(values.postId)
			: undefined;
		const type = postToEdit?.type ?? (values.type as Tables["LFGPost"]["type"]);

		const team = await TeamRepository.findMainTeamByUserId(user.id);

		const shouldIncludeTeam = LFGPost.isTeamType(type);

		errorToastIfFalsy(
			!shouldIncludeTeam || team,
			"Team needs to be set for this type of post",
		);

		const teamMemberIds =
			shouldIncludeTeam && team
				? JSON.stringify(
						LFGPost.shownTeamMemberIds({
							authorId: user.id,
							pickedIds: values.teamMemberIds.map(Number),
							teamMemberIds: team.members.map((member) => member.id),
						}),
					)
				: null;

		const plusTierVisibility = LFGPost.plusTierVisibility({
			requested: values.plusTierVisibility
				? Number(values.plusTierVisibility)
				: null,
			authorPlusTier: user.plusTier,
			type,
		});

		if (postToEdit) {
			await LFGRepository.updatePost(postToEdit.id, {
				text: values.postText,
				timezone: values.timezone,
				type,
				teamId: shouldIncludeTeam ? team?.id : null,
				teamMemberIds,
				plusTierVisibility,
				languages:
					values.languages.length > 0 ? JSON.stringify(values.languages) : null,
			});
		} else {
			const ownPosts = await LFGRepository.findByAuthorUserId(user.id);
			errorToastIfFalsy(
				ownPosts.every((post) => post.type !== type),
				"You already have a post of this type",
			);

			await LFGRepository.insertPost({
				text: values.postText,
				timezone: values.timezone,
				type,
				teamId: shouldIncludeTeam ? team?.id : null,
				teamMemberIds,
				authorId: user.id,
				plusTierVisibility,
				languages:
					values.languages.length > 0 ? JSON.stringify(values.languages) : null,
			});
		}

		UserCardRepository.clearCachedUserCard(postToEdit?.author.id ?? user.id);

		return redirect(LFG_PAGE, { revalidate: POST_KEYS });
	},
);

/** Deletes a post, by its author or staff. */
export const deletePost = defineMutation(id, async (postId) => {
	const post = await LFGRepository.findVisibleById(postId);
	errorToastIfFalsy(post, "Post not found", { revalidate: POST_KEYS });
	requirePermission(post, "DELETE");

	await LFGRepository.deletePost(postId);
	UserCardRepository.clearCachedUserCard(post.author.id);

	return reload({ revalidate: POST_KEYS });
});

/** Marks a post as still current, which keeps it from expiring. */
export const bumpPost = defineMutation(id, async (postId) => {
	const post = await LFGRepository.findVisibleById(postId);
	errorToastIfFalsy(post, "Post not found", { revalidate: POST_KEYS });
	requirePermission(post, "EDIT");

	await LFGRepository.bumpPost(postId);
	UserCardRepository.clearCachedUserCard(post.author.id);

	return reload({ revalidate: POST_KEYS });
});

async function findPostToEdit(postId: number) {
	const post = await LFGRepository.findVisibleById(postId);
	errorToastIfFalsy(post, "Post to update not found", {
		revalidate: POST_KEYS,
	});
	requirePermission(post, "EDIT");

	return post;
}
