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
import { numberField, stringConstant } from "~/form/fields";
import {
	_action,
	id,
	preprocess,
	safeJSONParse,
	superRefine,
} from "~/utils/schema";
import { bracketIdx } from "../tournament-bracket/tournament-bracket-schemas";
import { adminStaffFormSchema } from "./tournament-admin-staff-schemas";

/** {@link adminStaffFormSchema} plus the server-only rule that the author (always shown as organizer) can't be added as staff. */
export function adminStaffFormSchemaServer({
	tournament,
}: {
	tournament: Tournament;
}) {
	return v.pipe(
		adminStaffFormSchema({ isLan: tournament.isLan }),
		superRefine((data, ctx) => {
			for (const [index, staffer] of data.staff.entries()) {
				if (staffer.userId === tournament.ctx.author.id) {
					ctx.addIssue({
						message: "forms:errors.staffCannotBeAuthor",
						path: ["staff", index, "userId"],
					});
				}
			}
		}),
	);
}

/** Test tournaments' "Add fake teams" form of the admin teams page. */
export const addFakeTeamsFormSchema = v.object({
	_action: stringConstant("ADD_FAKE_TEAMS"),
	count: numberField({
		label: "labels.fakeTeamCount",
		min: 1,
		max: TOURNAMENT.FAKE_TEAMS_MAX_TOTAL_TEAMS,
	}),
});

export const adminTeamsActionSchema = v.union([
	v.object({
		_action: _action("CHECK_IN"),
		teamId: id,
		bracketIdx,
	}),
	v.object({
		_action: _action("CHECK_OUT"),
		teamId: id,
		bracketIdx,
	}),
	v.object({
		_action: _action("DELETE_TEAM"),
		teamId: id,
	}),
	v.object({
		_action: _action("DROP_TEAM_OUT"),
		teamId: id,
	}),
	v.object({
		_action: _action("UNDO_DROP_TEAM_OUT"),
		teamId: id,
	}),
	addFakeTeamsFormSchema,
	v.object({
		_action: _action("DELETE_FAKE_TEAMS"),
	}),
]);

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
				startTime: v.optional(v.number()),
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

export const adminBracketsActionSchema = v.union([
	v.object({
		_action: _action("RESET_BRACKET"),
		stageId: id,
	}),
	v.object({
		_action: _action("UPDATE_TOURNAMENT_PROGRESSION"),
		bracketProgression: bracketProgressionSchema,
	}),
	v.object({
		_action: _action("UPDATE_BRACKET_ORDER"),
		bracketOrder: preprocess(safeJSONParse, v.array(bracketIdx)),
	}),
	v.object({
		_action: _action("REOPEN_TOURNAMENT"),
	}),
]);

export const adminSeedsActionSchema = v.union([
	v.object({
		_action: _action("UPDATE_SEEDS"),
		seeds: preprocess(safeJSONParse, v.array(id)),
	}),
	v.object({
		_action: _action("UPDATE_STARTING_BRACKETS"),
		startingBrackets: preprocess(
			safeJSONParse,
			v.array(
				v.object({
					tournamentTeamId: id,
					startingBracketIdx: bracketIdx,
				}),
			),
		),
	}),
	v.object({
		_action: _action("UPDATE_AB_DIVISIONS"),
		abDivisions: preprocess(
			safeJSONParse,
			v.array(
				v.object({
					tournamentTeamId: id,
					abDivision: v.union([v.literal(0), v.literal(1), v.null()]),
				}),
			),
		),
	}),
]);
