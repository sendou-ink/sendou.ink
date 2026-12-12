/**
 * Rules for an organizer changing a team's roster, shared by the admin registration form, the public API
 * and the helpdesk's one-click actions so a change allowed on one is allowed on all. Organizers aren't
 * held to the tournament's own max roster size (a warning only), just to the {@link MAX_MEMBERS} ceiling.
 * Whether the player may play at all (bans, friend code, in-game name) is `TeamEligibility`'s.
 */
import * as R from "remeda";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";

/** Most members an organizer can put on a team, whatever the tournament's max roster size. */
export const MAX_MEMBERS = 12;

type TournamentTeam = NonNullable<ReturnType<Tournament["teamById"]>>;

/** Why a roster change can't be made (`BLOCKER`) or what the organizer should know before making it (`WARNING`). */
export type RosterIssue =
	| {
			type:
				| "ALREADY_ON_TEAM"
				| "NOT_ON_TEAM"
				| "ALREADY_CAPTAIN"
				| "TOO_MANY_MEMBERS"
				| "BELOW_MIN_ROSTER"
				| "REMOVES_CAPTAIN";
			severity: "BLOCKER";
	  }
	| { type: "REMOVES_PARTICIPANT"; severity: "BLOCKER"; userId: number }
	| {
			type: "ON_OTHER_TEAM";
			/** Before the start a player is on one team only, after it a sub may play for a second one. */
			severity: "BLOCKER" | "WARNING";
			userId: number;
			teamName: string;
	  }
	| {
			type: "ABOVE_TOURNAMENT_MAX" | "REGISTRATION_CLOSED";
			severity: "WARNING";
	  };

/**
 * Issues of giving the team (`undefined` for a team being registered) the roster `memberUserIds`, with
 * `rosterSize` counting members without an account yet. With `ownerUserId` given, the roster must keep them.
 */
export function rosterIssues({
	tournament,
	team,
	memberUserIds,
	rosterSize = memberUserIds.length,
	ownerUserId,
}: {
	tournament: Tournament;
	team: TournamentTeam | undefined;
	memberUserIds: number[];
	rosterSize?: number;
	ownerUserId?: number | null;
}): RosterIssue[] {
	const result: RosterIssue[] = [];
	const currentMemberIds = team?.memberUserIds ?? [];
	const addedIds = R.difference(memberUserIds, currentMemberIds);
	const removedIds = R.difference(currentMemberIds, memberUserIds);

	if (rosterSize > MAX_MEMBERS) {
		result.push({ type: "TOO_MANY_MEMBERS", severity: "BLOCKER" });
	} else if (addedIds.length > 0 && rosterSize > tournament.maxMembersPerTeam) {
		result.push({ type: "ABOVE_TOURNAMENT_MAX", severity: "WARNING" });
	}

	if (
		team &&
		team.checkIns.length > 0 &&
		rosterSize < tournament.minMembersPerTeam
	) {
		result.push({ type: "BELOW_MIN_ROSTER", severity: "BLOCKER" });
	}

	if (typeof ownerUserId === "number" && !memberUserIds.includes(ownerUserId)) {
		result.push({ type: "REMOVES_CAPTAIN", severity: "BLOCKER" });
	}

	if (team && tournament.hasStarted) {
		const participatedIds = tournament.participatedPlayerUserIdsByTeamId(
			team.id,
		);
		for (const userId of removedIds) {
			if (participatedIds.includes(userId)) {
				result.push({
					type: "REMOVES_PARTICIPANT",
					severity: "BLOCKER",
					userId,
				});
			}
		}
	}

	for (const userId of addedIds) {
		const otherTeam = tournament.teamMemberOfByUser({ id: userId });
		if (!otherTeam || otherTeam.id === team?.id) continue;

		result.push({
			type: "ON_OTHER_TEAM",
			severity: tournament.hasStarted ? "WARNING" : "BLOCKER",
			userId,
			teamName: otherTeam.name,
		});
	}

	if (team && addedIds.length > 0 && !tournament.registrationOpen) {
		result.push({ type: "REGISTRATION_CLOSED", severity: "WARNING" });
	}

	return result;
}

/** Issues of putting the user on the team, see {@link rosterIssues}. */
export function addMemberIssues({
	tournament,
	team,
	userId,
}: {
	tournament: Tournament;
	team: TournamentTeam;
	userId: number;
}): RosterIssue[] {
	if (team.memberUserIds.includes(userId)) {
		return [{ type: "ALREADY_ON_TEAM", severity: "BLOCKER" }];
	}

	return rosterIssues({
		tournament,
		team,
		memberUserIds: [...team.memberUserIds, userId],
	});
}

/** Issues of taking the user off the team, which keeps its captain, see {@link rosterIssues}. */
export function removeMemberIssues({
	tournament,
	team,
	userId,
}: {
	tournament: Tournament;
	team: TournamentTeam;
	userId: number;
}): RosterIssue[] {
	if (!team.memberUserIds.includes(userId)) {
		return [{ type: "NOT_ON_TEAM", severity: "BLOCKER" }];
	}

	return rosterIssues({
		tournament,
		team,
		memberUserIds: team.memberUserIds.filter((id) => id !== userId),
		ownerUserId: team.ownerUserId,
	});
}

/** Issues of making the user the team's captain. */
export function captainIssues({
	team,
	userId,
}: {
	team: TournamentTeam;
	userId: number;
}): RosterIssue[] {
	if (!team.memberUserIds.includes(userId)) {
		return [{ type: "NOT_ON_TEAM", severity: "BLOCKER" }];
	}
	if (team.ownerUserId === userId) {
		return [{ type: "ALREADY_CAPTAIN", severity: "BLOCKER" }];
	}

	return [];
}

/** The first issue keeping the change from being made, `undefined` when it can be. */
export function blockerOf(issues: RosterIssue[]) {
	return issues.find((issue) => issue.severity === "BLOCKER");
}
