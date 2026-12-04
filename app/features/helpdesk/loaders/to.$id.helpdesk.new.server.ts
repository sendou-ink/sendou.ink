import type { LoaderFunctionArgs } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import { isBannedByOrganization } from "~/features/tournament/tournament-utils.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import { notFound } from "~/utils/remix.server";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import * as HelpdeskRepository from "../HelpdeskRepository.server";

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const { tournament, tournamentId } = await tournamentFromParams(params, {
		for: "view",
	});
	const user = requireUser();
	const settings = TournamentHelpdesk.settingsOf(tournament.ctx.settings);
	if (!settings.enabled) notFound();

	const team = tournament.teamMemberOfByUser(user);
	const teamMatches = team
		? TournamentHelpdesk.teamMatchesOf(tournament, team.id)
		: [];

	return {
		note: settings.readBeforeAsking
			? { text: settings.readBeforeAsking }
			: null,
		blockReason: HelpdeskPost.newPostBlockReason({
			openPostCount: await HelpdeskRepository.countOpenByAuthorId({
				authorId: user.id,
				tournamentId,
			}),
			isTournamentFinalized: Boolean(tournament.ctx.isFinalized),
			isBannedByOrganization: await isBannedByOrganization({
				tournament,
				userId: user.id,
			}),
		}),
		categories: TournamentHelpdesk.categoriesOf({
			team: team ? { hasMatches: teamMatches.length > 0 } : null,
		}),
		teamMembers: team
			? await HelpdeskRepository.findAllUsersByIds(team.memberUserIds)
			: [],
		teamCaptainId: team?.ownerUserId ?? null,
		teamMatches,
	};
};
