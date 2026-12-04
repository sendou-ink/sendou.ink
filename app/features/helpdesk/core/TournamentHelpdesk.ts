/**
 * Rules of a tournament's helpdesk: its settings with their defaults, the categories it offers, the
 * matches of the requester's team a post can point at, and the checks a roster or check-in one-click
 * action runs before an organizer may press it (and again when it runs).
 */
import type {
	TournamentHelpdeskSettings,
	TournamentSettings,
} from "~/db/tables-json";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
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
	| "ROSTER_SIZE"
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

/**
 * The categories the helpdesk offers, in picker order. With `requester` given, only what fits them:
 * team categories need a team, a score dispute a match of it.
 */
export function categoriesOf(requester?: {
	team: { hasMatches: boolean } | null;
}): TournamentHelpdeskCategory[] {
	return TOURNAMENT_HELPDESK_CATEGORIES.filter((category) => {
		if (!requester) return true;
		if (!TOURNAMENT_TEAM_CATEGORIES.includes(category)) return true;
		if (!requester.team) return false;

		return category !== "SCORE_DISPUTE" || requester.team.hasMatches;
	});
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

/** What the "add player" action checks before putting the player on the team. */
export function addPlayerChecks({
	tournament,
	team,
	userId,
	isBannedByOrganization,
}: {
	tournament: Tournament;
	team: TournamentTeam | undefined;
	userId: number;
	/** A warning only: organizers may add players their organization banned, as everywhere else. */
	isBannedByOrganization: boolean;
}): OneClickCheck[] {
	if (!team) return [{ key: "NO_TEAM", status: "BLOCKER" }];
	if (team.memberUserIds.includes(userId)) {
		return [{ key: "ALREADY_ON_TEAM", status: "BLOCKER" }];
	}

	const result: OneClickCheck[] = isBannedByOrganization
		? [{ key: "ORG_BANNED", status: "WARNING" }]
		: [];

	const otherTeam = tournament.teamMemberOfByUser({ id: userId });
	if (otherTeam) {
		result.push({
			key: "ON_OTHER_TEAM",
			// after the start a sub may play for a second team, as when an organizer adds them otherwise
			status: tournament.hasStarted ? "WARNING" : "BLOCKER",
			values: { team: otherTeam.name },
		});
	} else {
		result.push({
			key: "NOT_ON_OTHER_TEAM",
			status: "OK",
			values: { tournament: tournament.ctx.name },
		});
	}

	const values = {
		from: team.memberUserIds.length,
		to: team.memberUserIds.length + 1,
		max: tournament.maxMembersPerTeam,
	};
	result.push(
		values.to > values.max
			? { key: "ROSTER_FULL", status: "BLOCKER", values }
			: { key: "ROSTER_SIZE", status: "OK", values },
	);

	if (!tournament.registrationOpen) {
		result.push({ key: "REGISTRATION_CLOSED", status: "WARNING" });
	}

	return result;
}

/** What the "remove player" action checks before taking the player off the team. */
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
	if (!team.memberUserIds.includes(userId)) {
		return [{ key: "NOT_ON_TEAM", status: "BLOCKER" }];
	}

	const result: OneClickCheck[] = [];
	if (team.ownerUserId === userId) {
		result.push({ key: "IS_OWNER", status: "BLOCKER" });
	}
	if (
		tournament.hasStarted &&
		tournament.participatedPlayerUserIdsByTeamId(team.id).includes(userId)
	) {
		result.push({ key: "HAS_PLAYED", status: "BLOCKER" });
	}

	const values = {
		from: team.memberUserIds.length,
		to: team.memberUserIds.length - 1,
		min: tournament.minMembersPerTeam,
	};
	if (team.checkIns.length > 0 && values.to < values.min) {
		result.push({ key: "BELOW_MIN_ROSTER", status: "BLOCKER", values });
	} else {
		result.push({ key: "ROSTER_SIZE_AFTER_REMOVE", status: "OK", values });
	}

	return result;
}

/** What the "change captain" action checks before handing the team to the member. */
export function changeCaptainChecks({
	team,
	userId,
}: {
	team: TournamentTeam | undefined;
	userId: number;
}): OneClickCheck[] {
	if (!team) return [{ key: "NO_TEAM", status: "BLOCKER" }];
	if (!team.memberUserIds.includes(userId)) {
		return [{ key: "NOT_ON_TEAM", status: "BLOCKER" }];
	}
	if (team.ownerUserId === userId) {
		return [{ key: "ALREADY_CAPTAIN", status: "BLOCKER" }];
	}

	return [];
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

/** Whether none of the checks keeps the action from running. */
export function passes(checks: OneClickCheck[]) {
	return checks.every((check) => check.status !== "BLOCKER");
}
