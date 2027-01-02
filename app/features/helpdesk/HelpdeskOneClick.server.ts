/**
 * One-click actions of helpdesk posts: what a handler does for the requester in one press (grant the
 * role, update the friend code, link the player, and on a tournament's helpdesk add or remove a player,
 * hand the team to a new captain or check the team in). A site action needs the same global role as the same action in `/admin`, a
 * tournament action runs the checks of `TournamentHelpdesk` first (the roster rules every organizer path shares). Resolving the post afterwards is up
 * to the caller.
 */
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import * as ModActionLogRepository from "~/features/admin/ModActionLogRepository.server";
import { requireUser } from "~/features/auth/core/user.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import * as OrganizerTeamActions from "~/features/tournament/core/OrganizerTeamActions.server";
import * as TeamEligibility from "~/features/tournament/core/TeamEligibility.server";
import { isBannedByOrganization } from "~/features/tournament/tournament-utils.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	notifyTournamentStatusChanged,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import {
	tournamentChannel,
	tournamentTeamChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import * as TournamentLFGRepository from "~/features/tournament-lfg/TournamentLFGRepository.server";
import { clearXPLeaderboardCaches } from "~/features/user-page/core/widgets/utils.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { requireRole } from "~/modules/permissions/guards.server";
import type { Role } from "~/modules/permissions/types";
import { invariant } from "~/utils/invariant";
import { normalizeFriendCode } from "~/utils/schema";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import * as HelpdeskCategory from "./core/HelpdeskCategory";
import * as TournamentHelpdesk from "./core/TournamentHelpdesk";
import type {
	HelpdeskCategory as HelpdeskCategoryType,
	HelpdeskOneClickAction,
	HelpdeskPostFields,
} from "./helpdesk-constants";

interface OneClickPost {
	id: number;
	authorId: number;
	tournamentId: number | null;
	tournamentTeamId: number | null;
	category: HelpdeskCategoryType;
	fields: HelpdeskPostFields;
}

type OneClickDefinition =
	| {
			/** Global role needed to run it, as for the same action in `/admin`. */
			role: Role;
			execute: (post: OneClickPost) => Promise<void>;
	  }
	| {
			/** A tournament's action, run by its organizers once its checks pass. */
			role: null;
			checks: (
				post: OneClickPost,
				tournament: Tournament,
			) =>
				| TournamentHelpdesk.OneClickCheck[]
				| Promise<TournamentHelpdesk.OneClickCheck[]>;
			execute: (post: OneClickPost, tournament: Tournament) => Promise<void>;
	  };

const ACTIONS: Record<HelpdeskOneClickAction, OneClickDefinition> = {
	GRANT_ARTIST: {
		role: "STAFF",
		execute: async (post) => {
			await AdminRepository.makeArtistByUserId(post.authorId);
			await ModActionLogRepository.insertRoleGiven({
				userId: post.authorId,
				role: "ARTIST",
			});
		},
	},
	GRANT_VIDEO_ADDER: {
		role: "STAFF",
		execute: async (post) => {
			await AdminRepository.makeVideoAdderByUserId(post.authorId);
			await ModActionLogRepository.insertRoleGiven({
				userId: post.authorId,
				role: "VIDEO_ADDER",
			});
		},
	},
	UPDATE_FRIEND_CODE: {
		role: "STAFF",
		execute: async (post) => {
			const friendCode = normalizeFriendCode(String(post.fields.friendCode));
			await UserRepository.insertFriendCode({
				friendCode,
				submitterUserId: requireUser().id,
				userId: post.authorId,
			});
			await ModActionLogRepository.insert({
				type: "UPDATE_FRIEND_CODE",
				targetUserId: post.authorId,
				metadata: { friendCode },
			});
		},
	},
	LINK_PLAYER: {
		role: "STAFF",
		execute: async (post) => {
			const playerId = Number(post.fields.playerId);
			errorToastIfFalsy(
				await XRankPlacementRepository.findPlacementsByPlayerId(playerId),
				"No X Rank player with this id",
			);

			await AdminRepository.linkUserAndPlayer({
				userId: post.authorId,
				playerId,
			});
			await ModActionLogRepository.insert({
				type: "LINK_PLAYER",
				targetUserId: post.authorId,
				metadata: { playerId },
			});
			clearXPLeaderboardCaches();
		},
	},
	ADD_PLAYER_TO_TEAM: {
		role: null,
		checks: async (post, tournament) => {
			const userId = Number(post.fields.player);

			return TournamentHelpdesk.addPlayerChecks({
				tournament,
				team: teamOf(post, tournament),
				userId,
				ineligibleReason: await TeamEligibility.ineligibleReason({
					tournament,
					userId,
					skip: ["ORG_BANNED"],
				}),
				isBannedByOrganization: await isBannedByOrganization({
					tournament,
					userId,
				}),
				isOnSubList: await TournamentLFGRepository.isOnSubList({
					tournamentId: tournament.ctx.id,
					userId,
				}),
			});
		},
		execute: async (post, tournament) => {
			await OrganizerTeamActions.addMember({
				tournament,
				team: teamOf(post, tournament)!,
				userId: Number(post.fields.player),
				organizer: requireUser(),
			});
		},
	},
	REMOVE_PLAYER_FROM_TEAM: {
		role: null,
		checks: (post, tournament) =>
			TournamentHelpdesk.removePlayerChecks({
				tournament,
				team: teamOf(post, tournament),
				userId: Number(post.fields.member),
			}),
		execute: async (post, tournament) => {
			await OrganizerTeamActions.removeMember({
				tournament,
				team: teamOf(post, tournament)!,
				userId: Number(post.fields.member),
			});
		},
	},
	CHANGE_CAPTAIN: {
		role: null,
		checks: (post, tournament) =>
			TournamentHelpdesk.changeCaptainChecks({
				team: teamOf(post, tournament),
				userId: Number(post.fields.newCaptain),
			}),
		execute: async (post, tournament) => {
			await OrganizerTeamActions.changeCaptain({
				tournament,
				team: teamOf(post, tournament)!,
				userId: Number(post.fields.newCaptain),
			});
		},
	},
	CHECK_IN_TEAM: {
		role: null,
		checks: (post, tournament) =>
			TournamentHelpdesk.checkInChecks({
				tournament,
				team: teamOf(post, tournament),
			}),
		execute: async (post, tournament) => {
			const team = teamOf(post, tournament)!;
			const target = TournamentHelpdesk.checkInTargetOf(tournament, team)!;

			await OrganizerTeamActions.checkIn({
				tournament,
				team,
				bracketIdx: target.bracketIdx,
			});
			clearTournamentDataCache(tournament.ctx.id);
			await notifyTournamentStatusChanged(
				tournament.ctx.id,
				team.memberUserIds,
			);
			ChatSystemMessage.send([
				{ channel: tournamentChannel(tournament.ctx.id) },
				{
					channel: tournamentTeamChannel({
						tournamentId: tournament.ctx.id,
						teamId: team.id,
					}),
				},
			]);
		},
	},
};

/**
 * The one-click action the handler (who may handle the post) can run on it, `null` when its category has
 * none, it is resolved or the handler lacks the role the action needs.
 */
export function actionFor(
	post: OneClickPost & { resolvedAt: Temporal.Instant | null },
	handler: { roles: Role[] },
): HelpdeskOneClickAction | null {
	if (post.resolvedAt !== null) return null;

	const action = HelpdeskCategory.oneClickActionOf(post.category, post.fields);
	if (!action) return null;

	const { role } = ACTIONS[action];
	if (role !== null && !handler.roles.includes(role)) return null;

	return action;
}

/** What the tournament post's one-click action checks before it runs, empty for an action without checks. */
export async function checksOf(
	post: OneClickPost,
	action: HelpdeskOneClickAction,
	tournament: Tournament,
): Promise<TournamentHelpdesk.OneClickCheck[]> {
	const definition = ACTIONS[action];

	return definition.role === null ? definition.checks(post, tournament) : [];
}

/** Runs the post's one-click action as the current user, who may handle the post. */
export async function run(post: OneClickPost) {
	const action = HelpdeskCategory.oneClickActionOf(post.category, post.fields);
	errorToastIfFalsy(action, "This request has no one-click action");

	const definition = ACTIONS[action];
	if (definition.role !== null) {
		requireRole(definition.role);
		await definition.execute(post);
		return;
	}

	invariant(post.tournamentId !== null, "Tournament action on a site post");
	const tournament = await tournamentFromDB(post.tournamentId);
	errorToastIfFalsy(
		TournamentHelpdesk.passes(await definition.checks(post, tournament)),
		"The action can't be run, see its checks",
	);

	await definition.execute(post, tournament);
}

function teamOf(post: OneClickPost, tournament: Tournament) {
	return post.tournamentTeamId === null
		? undefined
		: tournament.teamById(post.tournamentTeamId);
}
