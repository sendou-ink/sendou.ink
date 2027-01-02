import * as v from "valibot";
import {
	TOURNAMENT,
	TOURNAMENT_STAGE_TYPES,
} from "~/features/tournament/tournament-constants";
import * as Tiebreakers from "~/features/tournament-bracket/core/Bracket/Tiebreakers";
import * as Swiss from "~/features/tournament-bracket/core/engine/swiss/team-status";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import * as SkippedRounds from "~/features/tournament-bracket/core/SkippedRounds";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { idConstant, numberField } from "~/form/fields";
import { id, preprocess, safeJSONParse, superRefine } from "~/utils/schema";
import { bracketIdx } from "../tournament-bracket/tournament-bracket-schemas";
import {
	type AdminStaffFormValues,
	LAN_ONLY_STAFF_ROLES,
} from "./tournament-admin-staff-schemas";

/**
 * The rules of the staff form (`adminStaffFormSchema`) needing the tournament, over the values it parsed: the author (always
 * shown as organizer) can't be added as staff and LAN only roles are for LANs only.
 */
export function adminStaffRulesServer({
	tournament,
}: {
	tournament: Tournament;
}) {
	return v.pipe(
		v.custom<AdminStaffFormValues>(() => true),
		superRefine((data, ctx) => {
			for (const [index, staffer] of data.staff.entries()) {
				if (staffer.userId === tournament.ctx.author.id) {
					ctx.addIssue({
						message: "forms:errors.staffCannotBeAuthor",
						path: ["staff", index, "userId"],
					});
				}
				if (!tournament.isLan && LAN_ONLY_STAFF_ROLES.includes(staffer.role)) {
					ctx.addIssue({
						message: "Invalid role",
						path: ["staff", index, "role"],
					});
				}
			}
		}),
	);
}

export const addFakeTeamsFormSchema = v.object({
	tournamentId: idConstant(),
	count: numberField({
		label: "labels.fakeTeamCount",
		min: 1,
		max: TOURNAMENT.FAKE_TEAMS_MAX_TOTAL_TEAMS,
	}),
});

/** A team of the tournament an admin teams page mutation acts on. */
export const adminTeamSchema = v.object({
	tournamentId: id,
	teamId: id,
});

/** Checking a team in or out of the event (`bracketIdx` 0) or of a bracket with its own check-in. */
export const adminTeamCheckInSchema = v.object({
	tournamentId: id,
	teamId: id,
	bracketIdx,
});

const bracketProgressionSchema = preprocess(
	safeJSONParse,
	v.pipe(
		v.array(
			v.object({
				type: v.picklist(TOURNAMENT_STAGE_TYPES),
				name: v.pipe(
					v.string(),
					v.minLength(1),
					v.maxLength(TOURNAMENT.BRACKET_NAME_MAX_LENGTH),
				),
				settings: v.pipe(
					v.object({
						skippedRounds: v.optional(
							v.array(v.picklist(SkippedRounds.ALL_SKIPPABLE_ROUNDS)),
						),
						teamsPerGroup: v.optional(v.pipe(v.number(), v.integer())),
						hasAbDivisions: v.optional(v.boolean()),
						groupCount: v.optional(v.pipe(v.number(), v.integer())),
						roundCount: v.optional(v.pipe(v.number(), v.integer())),
						advanceThreshold: v.optional(v.pipe(v.number(), v.integer())),
						tiebreakers: v.optional(v.array(v.picklist(Tiebreakers.ALL_IDS))),
					}),
					superRefine((settings, ctx) => {
						if (!settings.advanceThreshold) return;

						const isValid = Swiss.isValidAdvanceThreshold({
							roundCount:
								settings.roundCount ?? TOURNAMENT.SWISS_DEFAULT_ROUND_COUNT,
							advanceThreshold: settings.advanceThreshold,
						});
						if (isValid) return;

						ctx.addIssue({
							message: "Invalid advance threshold for the given round count",
							path: ["advanceThreshold"],
						});
					}),
				),
				requiresCheckIn: v.boolean(),
				startTime: v.optional(v.instance(Temporal.Instant)),
				sources: v.optional(
					v.array(
						v.object({
							bracketIdx: v.number(),
							placements: v.array(v.number()),
							rest: v.optional(v.boolean()),
						}),
					),
				),
			}),
		),
		v.check(
			(progression) =>
				Progression.bracketsToValidationError(progression) === null,
			"Invalid bracket progression",
		),
	),
);

export const resetBracketSchema = v.object({
	tournamentId: id,
	stageId: id,
});

export const updateTournamentProgressionSchema = v.object({
	tournamentId: id,
	bracketProgression: bracketProgressionSchema,
});

export const updateBracketOrderSchema = v.object({
	tournamentId: id,
	bracketOrder: v.array(bracketIdx),
});

export const updateSeedsSchema = v.object({
	tournamentId: id,
	seeds: v.array(id),
});

export const updateStartingBracketsSchema = v.object({
	tournamentId: id,
	startingBrackets: v.array(
		v.object({
			tournamentTeamId: id,
			startingBracketIdx: bracketIdx,
		}),
	),
});

export const updateAbDivisionsSchema = v.object({
	tournamentId: id,
	abDivisions: v.array(
		v.object({
			tournamentTeamId: id,
			abDivision: v.union([v.literal(0), v.literal(1), v.null()]),
		}),
	),
});
