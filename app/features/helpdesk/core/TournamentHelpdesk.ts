/**
 * Rules of a tournament's helpdesk: its settings with their defaults, the categories it offers, the
 * matches of the requester's team a post can point at, and the checks a roster or check-in one-click
 * action runs before an organizer may press it (and again when it runs).
 */
import type {
	TournamentHelpdeskSettings,
	TournamentSettings,
} from "~/db/tables-json";
import * as OrganizerRoster from "~/features/tournament/core/OrganizerRoster";
import type * as TeamEligibility from "~/features/tournament/core/TeamEligibility.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentRegisterPage, tournamentTeamPage } from "~/utils/urls";
import {
	TOURNAMENT_HELPDESK_CATEGORIES,
	TOURNAMENT_TEAM_CATEGORIES,
	type TournamentHelpdeskCategory,
} from "../helpdesk-constants";

type TournamentTeam = NonNullable<ReturnType<Tournament["teamById"]>>;

/** A match of a team, for pointing a post at it. */
export interface TeamMatch {
	matchId: number;
	roundName: string | null;
	opponentName: string;
	isOngoing: boolean;
}

/** A check of a one-click action. A `BLOCKER` keeps it from running, a `WARNING` is shown with it. `key` is a translation key under `helpdesk:oneClick.check`. */
export interface OneClickCheck {
	key: OneClickCheckKey;
	status: "OK" | "WARNING" | "BLOCKER";
	values?: Record<string, string | number>;
}

type OneClickCheckKey =
	| "NO_TEAM"
	| "ALREADY_ON_TEAM"
	| "ORG_BANNED"
	| "ON_OTHER_TEAM"
	| "NOT_ON_OTHER_TEAM"
	| "ON_SUB_LIST"
	| "NOT_ON_SUB_LIST"
	| "USER_NOT_FOUND"
	| "SITE_BANNED"
	| "NO_FRIEND_CODE"
	| "NO_IN_GAME_NAME"
	| "ROSTER_SIZE"
	| "ROSTER_ABOVE_MAX"
	| "ROSTER_FULL"
	| "REGISTRATION_CLOSED"
	| "NOT_ON_TEAM"
	| "IS_OWNER"
	| "HAS_PLAYED"
	| "BELOW_MIN_ROSTER"
	| "ROSTER_SIZE_AFTER_REMOVE"
	| "ALREADY_CAPTAIN"
	| "NOTHING_TO_CHECK_IN"
	| "CHECK_IN_CONDITION"
	| "CHECKS_IN_FOR";

const DEFAULT_SETTINGS: TournamentHelpdeskSettings = {
	enabled: false,
	readBeforeAsking: null,
};

/** The tournament's helpdesk settings, off when the organizers never turned it on. */
export function settingsOf(
	settings: Pick<TournamentSettings, "helpdesk">,
): TournamentHelpdeskSettings {
	return settings.helpdesk ?? DEFAULT_SETTINGS;
}

/** The categories the helpdesk offers, in picker order. With `requester` given, only what fits them: team categories need a team. */
export function categoriesOf(requester?: {
	hasTeam: boolean;
}): TournamentHelpdeskCategory[] {
	return TOURNAMENT_HELPDESK_CATEGORIES.filter(
		(category) =>
			!requester ||
			requester.hasTeam ||
			!TOURNAMENT_TEAM_CATEGORIES.includes(category),
	);
}

/** Where the user has players join their team without the organizers, its invite link shown there. `null` when they can't, so adding one takes a request. */
export function addPlayerPageOf(
	tournament: Tournament,
	user: { id: number },
): string | null {
	const team = tournament.teamMemberOfByUser(user);
	if (!team || !tournament.canInviteMembers(user, team.id)) return null;
	if (team.memberUserIds.length >= tournament.maxMembersPerTeam) return null;

	const tournamentId = tournament.ctx.id;

	return tournament.hasStarted
		? tournamentTeamPage({ tournamentId, tournamentTeamId: team.id })
		: tournamentRegisterPage(tournamentId);
}

/** The started brackets' matches of the team that have both teams set, in bracket order. */
export function teamMatchesOf(
	tournament: Tournament,
	tournamentTeamId: number,
): TeamMatch[] {
	const result: TeamMatch[] = [];

	for (const bracket of tournament.brackets) {
		if (bracket.preview) continue;

		for (const match of bracket.data.match) {
			const opponentId =
				match.opponent1?.id === tournamentTeamId
					? match.opponent2?.id
					: match.opponent2?.id === tournamentTeamId
						? match.opponent1?.id
						: undefined;
			if (typeof opponentId !== "number") continue;

			result.push({
				matchId: match.id,
				roundName: tournament.matchContextNamesById(match.id).roundName ?? null,
				opponentName: tournament.teamById(opponentId)?.name ?? "",
				isOngoing: !match.winnerSide,
			});
		}
	}

	return result;
}

/** What the "add player" action checks before putting the player on the team, the rules of `OrganizerRoster` plus eligibility and, when the tournament has subs, whether the player signed up as one. */
export function addPlayerChecks({
	tournament,
	team,
	userId,
	ineligibleReason,
	isBannedByOrganization,
	isOnSubList,
}: {
	tournament: Tournament;
	team: TournamentTeam | undefined;
	userId: number;
	/** Why the player can't play in the tournament, checked without the organization ban (`isBannedByOrganization`). */
	ineligibleReason: TeamEligibility.IneligibleReason | null;
	/** A warning only: organizers may add players their organization banned, as everywhere else. */
	isBannedByOrganization: boolean;
	/** A warning only when not: organizers may add players who never signed up as subs. */
	isOnSubList: boolean;
}): OneClickCheck[] {
	if (!team) return [{ key: "NO_TEAM", status: "BLOCKER" }];

	const issues = OrganizerRoster.addMemberIssues({ tournament, team, userId });
	if (issueOf(issues, "ALREADY_ON_TEAM")) {
		return [{ key: "ALREADY_ON_TEAM", status: "BLOCKER" }];
	}

	const result: OneClickCheck[] = [];
	if (ineligibleReason) {
		result.push({ key: ineligibleReason, status: "BLOCKER" });
	}
	if (isBannedByOrganization) {
		result.push({ key: "ORG_BANNED", status: "WARNING" });
	}

	const otherTeam = issueOf(issues, "ON_OTHER_TEAM");
	result.push(
		otherTeam
			? {
					key: "ON_OTHER_TEAM",
					status: otherTeam.severity,
					values: { team: otherTeam.teamName },
				}
			: {
					key: "NOT_ON_OTHER_TEAM",
					status: "OK",
					values: { tournament: tournament.ctx.name },
				},
	);

	if (tournament.hasSubList) {
		result.push(
			isOnSubList
				? { key: "ON_SUB_LIST", status: "OK" }
				: { key: "NOT_ON_SUB_LIST", status: "WARNING" },
		);
	}

	const from = team.memberUserIds.length;
	const to = from + 1;
	if (issueOf(issues, "TOO_MANY_MEMBERS")) {
		result.push({
			key: "ROSTER_FULL",
			status: "BLOCKER",
			values: { from, max: OrganizerRoster.MAX_MEMBERS },
		});
	} else {
		result.push({
			key: issueOf(issues, "ABOVE_TOURNAMENT_MAX")
				? "ROSTER_ABOVE_MAX"
				: "ROSTER_SIZE",
			status: issueOf(issues, "ABOVE_TOURNAMENT_MAX") ? "WARNING" : "OK",
			values: { from, to, max: tournament.maxMembersPerTeam },
		});
	}

	if (issueOf(issues, "REGISTRATION_CLOSED")) {
		result.push({ key: "REGISTRATION_CLOSED", status: "WARNING" });
	}

	return result;
}

/** What the "remove player" action checks before taking the player off the team, the rules of `OrganizerRoster`. */
export function removePlayerChecks({
	tournament,
	team,
	userId,
}: {
	tournament: Tournament;
	team: TournamentTeam | undefined;
	userId: number;
}): OneClickCheck[] {
	if (!team) return [{ key: "NO_TEAM", status: "BLOCKER" }];

	const issues = OrganizerRoster.removeMemberIssues({
		tournament,
		team,
		userId,
	});
	if (issueOf(issues, "NOT_ON_TEAM")) {
		return [{ key: "NOT_ON_TEAM", status: "BLOCKER" }];
	}

	const result: OneClickCheck[] = [];
	if (issueOf(issues, "REMOVES_CAPTAIN")) {
		result.push({ key: "IS_OWNER", status: "BLOCKER" });
	}
	if (issueOf(issues, "REMOVES_PARTICIPANT")) {
		result.push({ key: "HAS_PLAYED", status: "BLOCKER" });
	}

	const values = {
		from: team.memberUserIds.length,
		to: team.memberUserIds.length - 1,
		min: tournament.minMembersPerTeam,
	};
	result.push(
		issueOf(issues, "BELOW_MIN_ROSTER")
			? { key: "BELOW_MIN_ROSTER", status: "BLOCKER", values }
			: { key: "ROSTER_SIZE_AFTER_REMOVE", status: "OK", values },
	);

	return result;
}

/** What the "change captain" action checks before handing the team to the member, the rules of `OrganizerRoster`. */
export function changeCaptainChecks({
	team,
	userId,
}: {
	team: TournamentTeam | undefined;
	userId: number;
}): OneClickCheck[] {
	if (!team) return [{ key: "NO_TEAM", status: "BLOCKER" }];

	return OrganizerRoster.captainIssues({ team, userId }).map((issue) => ({
		key: issue.type === "NOT_ON_TEAM" ? "NOT_ON_TEAM" : "ALREADY_CAPTAIN",
		status: "BLOCKER",
	}));
}

/**
 * The check-in the team is missing: the regular check-in of the tournament until it has it, then the
 * first follow-up bracket waiting for its check-in. `null` when there's none left to do before a bracket starts.
 */
export function checkInTargetOf(
	tournament: Tournament,
	team: TournamentTeam,
): { bracketIdx: number; isRegular: boolean } | null {
	const hasRegularCheckIn = team.checkIns.some(
		(checkIn) => checkIn.bracketIdx === null && !checkIn.isCheckOut,
	);
	if (!hasRegularCheckIn) {
		const bracketIdx = tournament.startingBracketIdxOfTeam(team);

		return tournament.bracketByIdx(bracketIdx)?.preview
			? { bracketIdx, isRegular: true }
			: null;
	}

	for (const bracketIdx of tournament.ctx.settings.bracketProgression.keys()) {
		const pending = tournament
			.bracketMetaByIdx(bracketIdx)
			?.teamsPendingCheckIn?.includes(team.id);
		if (pending && tournament.bracketByIdx(bracketIdx)?.preview) {
			return { bracketIdx, isRegular: false };
		}
	}

	return null;
}

/** What the "check in" action checks before checking the team in, see {@link checkInTargetOf}. */
export function checkInChecks({
	tournament,
	team,
}: {
	tournament: Tournament;
	team: TournamentTeam | undefined;
}): OneClickCheck[] {
	if (!team) return [{ key: "NO_TEAM", status: "BLOCKER" }];

	const target = checkInTargetOf(tournament, team);
	if (!target) return [{ key: "NOTHING_TO_CHECK_IN", status: "BLOCKER" }];

	if (target.isRegular) {
		const conditions = tournament.checkInConditionsFulfilledByTeamId(team.id);
		if (!conditions.isFulfilled) {
			return [
				{
					key: "CHECK_IN_CONDITION",
					status: "BLOCKER",
					values: { reason: conditions.reason ?? "" },
				},
			];
		}
	}

	return [
		{
			key: "CHECKS_IN_FOR",
			status: "OK",
			values: {
				bracket:
					tournament.bracketByIdx(target.bracketIdx)?.name ??
					tournament.ctx.name,
			},
		},
	];
}

export function passes(checks: OneClickCheck[]) {
	return checks.every((check) => check.status !== "BLOCKER");
}

function issueOf<T extends OrganizerRoster.RosterIssue["type"]>(
	issues: OrganizerRoster.RosterIssue[],
	type: T,
) {
	return issues.find(
		(issue): issue is Extract<OrganizerRoster.RosterIssue, { type: T }> =>
			issue.type === type,
	);
}
