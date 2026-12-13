import * as v from "valibot";
import { isBannedByOrganization } from "~/features/tournament/tournament-utils.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { superRefineAsync } from "~/utils/schema";
import { newTournamentPostSchema } from "./helpdesk-schemas";

/**
 * {@link newTournamentPostSchema} plus the rules needing the tournament, surfacing as field errors: the
 * player to add isn't on the requester's team already nor banned by the organization, the member and the
 * new captain are on the requester's team (the new captain not already captain).
 */
export function newTournamentPostSchemaServer({
	tournament,
	user,
}: {
	tournament: Tournament;
	user: { id: number };
}) {
	return v.pipeAsync(
		newTournamentPostSchema,
		superRefineAsync(async (data, ctx) => {
			const team = tournament.teamMemberOfByUser(user);

			switch (data.category) {
				case "ADD_PLAYER": {
					if (team?.memberUserIds.includes(data.player)) {
						ctx.addIssue({
							message: "forms:errors.helpdeskAlreadyOnTeam",
							path: ["player"],
						});
					} else if (
						await isBannedByOrganization({ tournament, userId: data.player })
					) {
						ctx.addIssue({
							message: "forms:errors.helpdeskPlayerOrgBanned",
							path: ["player"],
						});
					}
					break;
				}
				case "REMOVE_PLAYER": {
					if (!team?.memberUserIds.includes(Number(data.member))) {
						ctx.addIssue({
							message: "forms:errors.helpdeskNotTeamMember",
							path: ["member"],
						});
					}
					break;
				}
				case "CHANGE_CAPTAIN": {
					const newCaptainId = Number(data.newCaptain);
					if (!team?.memberUserIds.includes(newCaptainId)) {
						ctx.addIssue({
							message: "forms:errors.helpdeskNotTeamMember",
							path: ["newCaptain"],
						});
					} else if (team.ownerUserId === newCaptainId) {
						ctx.addIssue({
							message: "forms:errors.helpdeskAlreadyCaptain",
							path: ["newCaptain"],
						});
					}
					break;
				}
			}
		}),
	);
}
