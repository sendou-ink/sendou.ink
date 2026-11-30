import { redirect } from "react-router";
import type { Tables } from "~/db/tables";
import { requireUser } from "~/features/auth/core/user.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { defineAction } from "~/form/define-action.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { errorToastIfFalsy } from "~/utils/remix.server";
import { LFG_PAGE } from "~/utils/urls";
import * as LFGRepository from "../LFGRepository.server";
import { TEAM_POST_TYPES } from "../lfg-constants";
import { lfgNewSchema } from "../lfg-schemas";

export const action = defineAction({ body: lfgNewSchema }, async ({ body }) => {
	const user = requireUser();

	const postToEdit = body.postId
		? await findPostToEdit(body.postId)
		: undefined;
	const type = postToEdit?.type ?? (body.type as Tables["LFGPost"]["type"]);

	const team = await TeamRepository.findMainTeamByUserId(user.id);

	const shouldIncludeTeam = TEAM_POST_TYPES.includes(type);

	errorToastIfFalsy(
		!shouldIncludeTeam || team,
		"Team needs to be set for this type of post",
	);

	const plusTierVisibility = resolvePlusTierVisibility({
		requested: body.plusTierVisibility,
		userPlusTier: user.plusTier,
		type,
	});

	if (postToEdit) {
		await LFGRepository.updatePost(postToEdit.id, {
			text: body.postText,
			timezone: body.timezone,
			type,
			teamId: shouldIncludeTeam ? team?.id : null,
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

/** Only plus members can restrict a post, to their own tier at most. A tier dropped since the post was made is clamped to the current one. */
const resolvePlusTierVisibility = ({
	requested,
	userPlusTier,
	type,
}: {
	requested: string | null | undefined;
	userPlusTier: number | null;
	type: Tables["LFGPost"]["type"];
}) => {
	if (!requested || !userPlusTier || type === "COACH_FOR_TEAM") return null;

	return Math.max(Number(requested), userPlusTier);
};
