import type { Tables } from "~/db/tables";
import { requireUser } from "~/features/auth/core/user.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { defineAction } from "~/form/define-action.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { redirect } from "~/utils/http";
import { errorToastIfFalsy } from "~/utils/remix.server";
import { LFG_PAGE } from "~/utils/urls";
import * as LFGPost from "../core/LFGPost";
import * as LFGRepository from "../LFGRepository.server";
import { lfgNewSchema } from "../lfg-schemas";

export const action = defineAction({ body: lfgNewSchema }, async ({ body }) => {
	const user = requireUser();

	const postToEdit = body.postId
		? await findPostToEdit(body.postId)
		: undefined;
	const type = postToEdit?.type ?? (body.type as Tables["LFGPost"]["type"]);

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
						pickedIds: body.teamMemberIds.map(Number),
						teamMemberIds: team.members.map((member) => member.id),
					}),
				)
			: null;

	const plusTierVisibility = LFGPost.plusTierVisibility({
		requested: body.plusTierVisibility ? Number(body.plusTierVisibility) : null,
		authorPlusTier: user.plusTier,
		type,
	});

	if (postToEdit) {
		await LFGRepository.updatePost(postToEdit.id, {
			text: body.postText,
			timezone: body.timezone,
			type,
			teamId: shouldIncludeTeam ? team?.id : null,
			teamMemberIds,
			plusTierVisibility,
			languages:
				body.languages.length > 0 ? JSON.stringify(body.languages) : null,
		});
	} else {
		const ownPosts = await LFGRepository.findByAuthorUserId(user.id);
		errorToastIfFalsy(
			ownPosts.every((post) => post.type !== type),
			"You already have a post of this type",
		);

		await LFGRepository.insertPost({
			text: body.postText,
			timezone: body.timezone,
			type,
			teamId: shouldIncludeTeam ? team?.id : null,
			teamMemberIds,
			authorId: user.id,
			plusTierVisibility,
			languages:
				body.languages.length > 0 ? JSON.stringify(body.languages) : null,
		});
	}

	return redirect(LFG_PAGE);
});

const findPostToEdit = async (postId: number) => {
	const post = await LFGRepository.findVisibleById(postId);
	errorToastIfFalsy(post, "Post to update not found");
	requirePermission(post, "EDIT");

	return post;
};
