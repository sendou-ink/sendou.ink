/**
 * Changes an organizer makes to one team of their tournament: adding or removing a member, changing
 * its captain and checking the team in. Shared by the admin page, the public API and the helpdesk's one-click actions, so the same
 * rules apply wherever an organizer makes them. Each throws an error toast when the change isn't allowed.
 */
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as OrganizerRoster from "~/features/tournament/core/OrganizerRoster";
import * as PendingCheckIns from "~/features/tournament/core/PendingCheckIns.server";
import * as TeamEligibility from "~/features/tournament/core/TeamEligibility.server";
import * as TeamJoin from "~/features/tournament/core/TeamJoin.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import {
	tournamentChannel,
	tournamentTeamChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentLFGChannel } from "~/features/tournament-lfg/tournament-lfg-utils";
import { invariant } from "~/utils/invariant";
import { errorToast, errorToastIfFalsy } from "~/utils/toasts.server";
import { assertUnreachable } from "~/utils/types";

type TournamentTeam = NonNullable<ReturnType<Tournament["teamById"]>>;

/**
 * Puts the user on the team, see `OrganizerRoster` for the rules. After the start a player on another team
 * that never checked in leaves it, and it is deleted. Organization bans don't apply, the organizer decides.
 */
export async function addMember({
	tournament,
	team,
	userId,
	organizer,
}: {
	tournament: Tournament;
	team: TournamentTeam;
	userId: number;
	organizer: { username: string };
}) {
	const tournamentId = tournament.ctx.id;
	const previousTeam = tournament.teamMemberOfByUser({ id: userId });

	requireNoBlocker(
		OrganizerRoster.addMemberIssues({ tournament, team, userId }),
	);

	await TeamEligibility.requireEligible({
		tournament,
		userId,
		username: "User",
		skip: ["ORG_BANNED"],
	});

	const leftLfgUserIds = await TeamJoin.beforeJoin({ userId, tournamentId });

	// this team is not checked in & tournament started, so we can simply delete it
	const previousTeamIdToDelete =
		previousTeam && previousTeam.checkIns.length === 0 && tournament.hasStarted
			? previousTeam.id
			: undefined;
	const joinedUserIds = await TournamentTeamRepository.join({
		userId,
		newTeamId: team.id,
		previousTeamIdToDelete,
		isOrganizerAdded: true,
		allowOtherTeamMembership: tournament.hasStarted,
	});

	ChatSystemMessage.notifyRoomsChanged([
		...leftLfgUserIds,
		...(joinedUserIds ?? []),
	]);
	errorToastIfFalsy(joinedUserIds, "User is already in a team");

	await TeamJoin.afterJoined({
		tournament,
		teamId: team.id,
		userIds: [userId],
		addedBy: { username: organizer.username, team },
	});

	sendRosterChanged({ tournamentId, teamId: team.id });
}

/** Takes the user off the team, see `OrganizerRoster` for the rules. */
export async function removeMember({
	tournament,
	team,
	userId,
}: {
	tournament: Tournament;
	team: TournamentTeam;
	userId: number;
}) {
	const tournamentId = tournament.ctx.id;

	requireNoBlocker(
		OrganizerRoster.removeMemberIssues({ tournament, team, userId }),
	);

	if (team.activeRosterUserIds?.includes(userId)) {
		await TournamentTeamRepository.setActiveRoster({
			teamId: team.id,
			activeRosterUserIds: null,
		});
	}

	await TournamentTeamRepository.leave({ userId, teamId: team.id });

	ShowcaseTournaments.removeFromCached({
		tournamentId,
		type: "participant",
		userId,
	});
	await ShowcaseTournaments.refreshCachedTournamentCounts(tournamentId);

	sendRosterChanged({ tournamentId, teamId: team.id });
}

/** Makes the member the team's captain, the old captain staying on as a regular member. */
export async function changeCaptain({
	tournament,
	team,
	userId,
}: {
	tournament: Tournament;
	team: TournamentTeam;
	userId: number;
}) {
	requireNoBlocker(OrganizerRoster.captainIssues({ team, userId }));

	await TournamentTeamRepository.updateOwner({
		tournamentTeamId: team.id,
		newOwnerUserId: userId,
	});

	sendRosterChanged({ tournamentId: tournament.ctx.id, teamId: team.id });
}

/**
 * Checks the team in for the bracket: the regular check-in of the tournament for a bracket without
 * sources, else the follow-up bracket's own. Only before the bracket starts. Clear the tournament data
 * cache and tell the members their status changed afterwards.
 */
export async function checkIn({
	tournament,
	team,
	bracketIdx,
}: {
	tournament: Tournament;
	team: TournamentTeam;
	bracketIdx: number;
}) {
	const tournamentId = tournament.ctx.id;

	const bracket = tournament.bracketByIdx(bracketIdx);
	invariant(bracket, "Invalid bracket idx");
	// a starting bracket (no sources) takes the regular check-in of the tournament
	const isRegular = !bracket.sources;

	errorToastIfFalsy(
		!isRegular ||
			tournament.checkInConditionsFulfilledByTeamId(team.id).isFulfilled,
		`Can't check-in - ${tournament.checkInConditionsFulfilledByTeamId(team.id).reason}`,
	);
	errorToastIfFalsy(
		team.checkIns.length > 0 || isRegular,
		"Can't check-in to follow up bracket if not checked in for the event itself",
	);
	errorToastIfFalsy(bracket.preview, "Bracket has been started");

	await TournamentTeamRepository.checkIn(team.id, {
		bracketIdx: isRegular ? undefined : bracketIdx,
	});
	await ShowcaseTournaments.refreshCachedTournamentCounts(tournamentId);

	if (isRegular) {
		PendingCheckIns.clearCache();
		await resolveNotifications({
			userIds: team.memberUserIds,
			type: "TO_CHECK_IN_OPENED",
			meta: { tournamentId },
		});
	}
}

function requireNoBlocker(issues: OrganizerRoster.RosterIssue[]) {
	const blocker = OrganizerRoster.blockerOf(issues);
	if (blocker) errorToast(blockerMessage(blocker));
}

function blockerMessage(issue: OrganizerRoster.RosterIssue) {
	switch (issue.type) {
		case "ALREADY_ON_TEAM":
			return "User is already in this team";
		case "ON_OTHER_TEAM":
			return "User is already in a team";
		case "NOT_ON_TEAM":
			return "User is not in this team";
		case "ALREADY_CAPTAIN":
			return "User is already captain";
		case "TOO_MANY_MEMBERS":
			return `Team can't have more than ${OrganizerRoster.MAX_MEMBERS} members`;
		case "BELOW_MIN_ROSTER":
			return "Can't remove last member from checked in team";
		case "REMOVES_CAPTAIN":
			return "Cannot remove team owner";
		case "REMOVES_PARTICIPANT":
			return "Cannot remove player that has participated in the tournament";
		case "ABOVE_TOURNAMENT_MAX":
		case "REGISTRATION_CLOSED":
			throw new Error(`Not a blocker: ${issue.type}`);
		default:
			assertUnreachable(issue);
	}
}

function sendRosterChanged({
	tournamentId,
	teamId,
}: {
	tournamentId: number;
	teamId: number;
}) {
	clearTournamentDataCache(tournamentId);

	ChatSystemMessage.send([
		{ channel: tournamentLFGChannel(tournamentId) },
		{ channel: tournamentChannel(tournamentId) },
		{ channel: tournamentTeamChannel({ tournamentId, teamId }) },
	]);
}
