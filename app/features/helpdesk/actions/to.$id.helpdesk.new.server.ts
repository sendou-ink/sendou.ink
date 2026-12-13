import { type Params, redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { isBannedByOrganization } from "~/features/tournament/tournament-utils.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import { defineAction } from "~/form/define-action.server";
import { errorToastIfFalsy } from "~/utils/remix.server";
import * as HelpdeskCategory from "../core/HelpdeskCategory";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import * as HelpdeskInbox from "../HelpdeskInbox.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import * as HelpdeskTournamentWebhook from "../HelpdeskTournamentWebhook.server";
import { uploadPostImages } from "../helpdesk-images.server";
import { NEW_POST_MAX_BODY_BYTES } from "../helpdesk-schemas";
import { newTournamentPostSchemaServer } from "../helpdesk-schemas.server";
import { tournamentHelpdeskPostPage } from "../helpdesk-urls";

export const action = defineAction(
	{ body: newPostBodySchema, maxBodyBytes: NEW_POST_MAX_BODY_BYTES },
	async ({ params, body }) => {
		const { tournament, tournamentId } = await tournamentFromParams(params, {
			for: "view",
		});
		const user = requireUser();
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
				body.category,
			),
			"This category isn't available",
		);
		const { images, ...request } = HelpdeskCategory.splitRequest(body);
		const { id: postId } = await HelpdeskRepository.insert({
			...request,
			imageUrls: await uploadPostImages(images),
			authorId: user.id,
			tournamentId,
			tournamentTeamId: team?.id ?? null,
		});
		HelpdeskInbox.notifyChanged({ tournamentId });
		if (team) ChatSystemMessage.notifyRoomsChanged(team.memberUserIds);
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

		return redirect(tournamentHelpdeskPostPage(tournamentId, postId));
	},
);

async function newPostBodySchema({ params }: { params: Params<string> }) {
	const { tournament } = await tournamentFromParams(params, { for: "view" });

	return newTournamentPostSchemaServer({ tournament, user: requireUser() });
}
