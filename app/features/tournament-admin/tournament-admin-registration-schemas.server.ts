import * as R from "remeda";
import * as v from "valibot";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as OrganizerRoster from "~/features/tournament/core/OrganizerRoster";
import * as TeamEligibility from "~/features/tournament/core/TeamEligibility.server";
import * as TeamPick from "~/features/tournament/core/TeamPick";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { tournamentTeamNameTaken } from "~/features/tournament/tournament-utils.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { superRefineAsync } from "~/utils/schema";
import { assertUnreachable } from "~/utils/types";
import {
	type AdminRegistrationFormData,
	adminRegistrationFormSchema,
	placeholderNameKey,
} from "./tournament-admin-registration-schemas";

/**
 * {@link adminRegistrationFormSchema} plus server-only validations surfacing as field errors:
 * unique name, the roster rules of `OrganizerRoster`, per-member friend code / in-game name / ban checks.
 */
export function adminRegistrationFormSchemaServer({
	tournament,
}: {
	tournament: Tournament;
}) {
	return v.pipeAsync(
		adminRegistrationFormSchema,
		adminRegistrationRulesServer({ tournament }),
	);
}

/** The server-only validations of {@link adminRegistrationFormSchemaServer}, over the values the form's schema parsed. */
export function adminRegistrationRulesServer({
	tournament,
}: {
	tournament: Tournament;
}) {
	return v.pipeAsync(
		v.custom<AdminRegistrationFormData>(() => true),
		superRefineAsync(async (data, ctx) => {
			const name = data.linkedTeam
				? typeof data.teamId === "number"
					? (await TeamRepository.findById(data.teamId))?.name
					: undefined
				: data.pickUpName;
			if (
				R.isNonNullish(name) &&
				tournamentTeamNameTaken({
					tournament,
					name,
					exceptTournamentTeamId: data.tournamentTeamId ?? undefined,
				})
			) {
				ctx.addIssue({
					message: "forms:errors.regTeamNameTaken",
					path: [data.linkedTeam ? "teamId" : "pickUpName"],
				});
			}

			// the map pool is only written while it can still be changed, matching the field's visibility
			const teamPick = tournament.teamPickSettings;
			if (teamPick && !tournament.hasStarted) {
				const currentMapPool =
					typeof data.tournamentTeamId === "number"
						? ((
								await TournamentTeamRepository.findMapPoolsByTeamIds([
									data.tournamentTeamId,
								])
							).get(data.tournamentTeamId) ?? [])
						: [];
				// a pool can stop being valid after picking (map banned, pool changed), so only
				// a changed pool is validated and an untouched one can't block unrelated edits
				const mapPoolChanged =
					MapPool.serialize(data.mapPool) !== MapPool.serialize(currentMapPool);

				if (mapPoolChanged) {
					const status = TeamPick.validateTeamPool({
						mapPool: new MapPool(data.mapPool),
						teamPick,
						pool: tournament.mapPool,
					});

					if (status !== "VALID") {
						ctx.addIssue({
							message: "forms:errors.invalidMapPool",
							path: ["mapPool"],
						});
					}
				}
			}

			const team =
				typeof data.tournamentTeamId === "number"
					? tournament.teamById(data.tournamentTeamId)
					: undefined;
			const currentMemberIds = team?.memberUserIds ?? [];

			const rosterBlockers = OrganizerRoster.rosterIssues({
				tournament,
				team,
				memberUserIds: data.members.flatMap((member) => member.userId ?? []),
				rosterSize: data.members.length,
			}).filter((issue) => issue.severity === "BLOCKER");
			for (const blocker of R.uniqueBy(rosterBlockers, (issue) => issue.type)) {
				const message = rosterErrorKey(blocker.type);
				if (message) ctx.addIssue({ message, path: ["members"] });
			}

			const otherTeamsPlaceholderNames = data.members.some(
				(member) => member.isPlaceholder,
			)
				? new Set(
						(
							await TournamentTeamRepository.findPlaceholderNamesByTournamentId(
								tournament.ctx.id,
							)
						)
							.filter(
								(placeholder) => placeholder.tournamentTeamId !== team?.id,
							)
							.map((placeholder) => placeholderNameKey(placeholder.username)),
					)
				: new Set<string>();

			for (const [index, member] of data.members.entries()) {
				if (
					member.isPlaceholder &&
					member.placeholderName &&
					otherTeamsPlaceholderNames.has(
						placeholderNameKey(member.placeholderName),
					)
				) {
					ctx.addIssue({
						message: "forms:errors.regPlaceholderNameTaken",
						path: ["members", index, "placeholderName"],
					});
				}

				if (typeof member.userId !== "number") {
					if (!member.isPlaceholder) continue;

					if (!tournament.isLan) {
						ctx.addIssue({
							message: "forms:errors.regPlaceholderLanOnly",
							path: ["members", index, "placeholderName"],
						});
					}

					if (
						tournament.ctx.settings.requireInGameNames &&
						!member.inGameName
					) {
						ctx.addIssue({
							message: "forms:errors.required",
							path: ["members", index, "inGameName"],
						});
					}
					continue;
				}

				const path = ["members", index, "userId"];

				const isCurrentMember = currentMemberIds.includes(member.userId);

				// a placeholder belongs to the one team it was created for, it is never added anywhere else
				const placeholder = isCurrentMember
					? await UserRepository.findPlaceholderById(member.userId)
					: undefined;
				if (placeholder) {
					if (
						tournament.ctx.settings.requireInGameNames &&
						!member.inGameName &&
						!placeholder.inGameName
					) {
						ctx.addIssue({
							message: "forms:errors.required",
							path: ["members", index, "inGameName"],
						});
					}
					continue;
				}

				if (member.isPlaceholder) {
					ctx.addIssue({
						message: "forms:errors.regMemberInvalid",
						path: ["members", index, "placeholderName"],
					});
					continue;
				}

				const reason = await TeamEligibility.ineligibleReason({
					tournament,
					userId: member.userId,
					skip: [
						"ORG_BANNED",
						// only members not already on the team are subject to the ban check
						...(isCurrentMember ? (["SITE_BANNED"] as const) : []),
						// the in-game name given in the form is registered instead of the profile's
						...(member.inGameName ? (["NO_IN_GAME_NAME"] as const) : []),
					],
				});
				if (reason) {
					ctx.addIssue({ message: reasonErrorKey(reason), path });
				}
				if (reason === "USER_NOT_FOUND" || isCurrentMember) continue;

				const isOnOtherTeam = rosterBlockers.some(
					(issue) =>
						issue.type === "ON_OTHER_TEAM" && issue.userId === member.userId,
				);
				if (isOnOtherTeam) {
					ctx.addIssue({
						message: "forms:errors.regMemberOnAnotherTeam",
						path,
					});
				}
			}
		}),
	);
}

/** The roster-wide error of the blocker, `null` for one shown on its member's row. */
function rosterErrorKey(type: OrganizerRoster.RosterIssue["type"]) {
	switch (type) {
		case "TOO_MANY_MEMBERS":
			return "forms:errors.regTooManyMembers";
		case "BELOW_MIN_ROSTER":
			return "forms:errors.regCheckedInBelowMinRoster";
		case "REMOVES_PARTICIPANT":
			return "forms:errors.regCannotRemoveParticipatedPlayer";
		default:
			return null;
	}
}

function reasonErrorKey(reason: TeamEligibility.IneligibleReason) {
	switch (reason) {
		case "USER_NOT_FOUND":
			return "forms:errors.regMemberInvalid";
		case "SITE_BANNED":
		case "ORG_BANNED":
			return "forms:errors.regMemberBanned";
		case "NO_FRIEND_CODE":
			return "forms:errors.regMemberNoFriendCode";
		case "NO_IN_GAME_NAME":
			return "forms:errors.regMemberNoInGameName";
		default:
			assertUnreachable(reason);
	}
}
