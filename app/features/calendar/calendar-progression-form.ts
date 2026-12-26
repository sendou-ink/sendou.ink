import { addMilliseconds } from "date-fns";
import * as v from "valibot";
import type { Tables } from "~/db/tables";
import type {
	SkippableRound,
	TournamentStageSettings,
	TournamentTiebreaker,
} from "~/db/tables-json";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import * as Tiebreakers from "~/features/tournament-bracket/core/Bracket/Tiebreakers";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import * as SkippedRounds from "~/features/tournament-bracket/core/SkippedRounds";
import { isEliminationType } from "~/features/tournament-bracket/tournament-bracket-utils";
import {
	array,
	customField,
	datetimeOptional,
	fieldset,
	radioGroup,
	select,
	selectDynamic,
	textField,
	textFieldOptional,
	toggle,
} from "~/form/fields";
import { superRefine, type ValidationCtx } from "~/utils/schema";
import { assertUnreachable } from "~/utils/types";

const SWISS_DEFAULT_ADVANCE_THRESHOLD = 3;

export interface BracketFormValue {
	name: string;
	type: Tables["TournamentStage"]["type"];
	tiebreakers: TournamentTiebreaker[];
	/** (SE & DE) Rounds not played, see `SkippedRounds`. */
	skippedRounds: SkippableRound[];
	/** (SE & DE) More than 1 = split into groups, each playing its own elimination bracket. */
	eliminationGroupCount: string;
	teamsPerGroup: string;
	hasAbDivisions: boolean;
	groupCount: string;
	roundCount: string;
	earlyAdvance: boolean;
	advanceThreshold: string;
	startTime?: Date | null;
	requiresCheckIn: boolean;
}

export interface ProgressionSourceFormValue {
	/** Index of the source bracket in the `brackets` form field, as a string (select value). */
	bracketIdx: string;
	placements: string | null;
}

export interface ProgressionFormValue {
	source: "SIGN_UP" | "BRACKET";
	sources: ProgressionSourceFormValue[];
}

// extracted so the literal item values don't widen to `string` in the fieldset's inferred value type
const bracketTypeField = select({
	label: "labels.format",
	items: [
		{
			value: "single_elimination",
			label: "options.format.single_elimination",
		},
		{
			value: "double_elimination",
			label: "options.format.double_elimination",
		},
		{ value: "round_robin", label: "options.format.round_robin" },
		{ value: "swiss", label: "options.format.swiss" },
	],
	initialValue: "double_elimination",
});

const progressionSourceField = radioGroup({
	label: "labels.teamsJoinFrom",
	items: [
		{ value: "SIGN_UP", label: "options.bracketSource.SIGN_UP" },
		{ value: "BRACKET", label: "options.bracketSource.BRACKET" },
	],
});

const bracketFieldset = fieldset({
	fields: v.object({
		name: textField({
			label: "labels.bracketName",
			maxLength: TOURNAMENT.BRACKET_NAME_MAX_LENGTH,
		}),
		type: bracketTypeField,
		tiebreakers: customField(
			{ initialValue: [] },
			v.array(v.picklist(Tiebreakers.ALL_IDS)),
		),
		skippedRounds: customField(
			{ initialValue: [] },
			v.array(v.picklist(SkippedRounds.ALL_SKIPPABLE_ROUNDS)),
		),
		eliminationGroupCount: select({
			label: "labels.groupCount",
			bottomText: "bottomTexts.eliminationGroupCount",
			items: TOURNAMENT.ELIMINATION_GROUP_COUNT_OPTIONS.map((count) => ({
				value: String(count),
				label: () => String(count),
			})),
			initialValue: "1",
		}),
		teamsPerGroup: selectDynamic({
			label: "labels.teamsPerGroup",
			bottomText: "bottomTexts.teamsPerGroup",
			initialValue: String(TOURNAMENT.RR_DEFAULT_TEAM_COUNT_PER_GROUP),
		}),
		hasAbDivisions: toggle({
			label: "labels.abDivisions",
			bottomText: "bottomTexts.abDivisions",
		}),
		groupCount: select({
			label: "labels.groupCount",
			items: [1, 2, 3, 4, 5, 6].map((count) => ({
				value: String(count),
				label: () => String(count),
			})),
			initialValue: String(TOURNAMENT.SWISS_DEFAULT_GROUP_COUNT),
		}),
		roundCount: select({
			label: "labels.roundCount",
			items: [3, 4, 5, 6, 7, 8].map((count) => ({
				value: String(count),
				label: () => String(count),
			})),
			initialValue: String(TOURNAMENT.SWISS_DEFAULT_ROUND_COUNT),
		}),
		earlyAdvance: toggle({
			label: "labels.earlyAdvance",
			bottomText: "bottomTexts.earlyAdvance",
		}),
		advanceThreshold: selectDynamic({
			label: "labels.advanceThreshold",
			initialValue: String(SWISS_DEFAULT_ADVANCE_THRESHOLD),
		}),
		startTime: datetimeOptional({
			label: "labels.startTime",
			bottomText: "bottomTexts.bracketStartTime",
		}),
		requiresCheckIn: toggle({
			label: "labels.requiresCheckIn",
			bottomText: "bottomTexts.requiresCheckIn",
		}),
	}),
});

const progressionSourceFieldset = fieldset({
	fields: v.object({
		bracketIdx: selectDynamic({
			label: "labels.sourceBracket",
			initialValue: "0",
		}),
		placements: textFieldOptional({
			label: "labels.placements",
			placeholder: "placeholders.placements",
			maxLength: 100,
		}),
	}),
});

const progressionEntryFieldset = fieldset({
	fields: v.object({
		source: progressionSourceField,
		sources: array({
			min: 1,
			max: TOURNAMENT.MAX_BRACKETS_PER_TOURNAMENT - 1,
			field: progressionSourceFieldset,
		}),
	}),
});

export const bracketsFormField = array({
	label: "labels.brackets",
	max: TOURNAMENT.MAX_BRACKETS_PER_TOURNAMENT,
	field: bracketFieldset,
});

export const progressionFormField = array({
	label: "labels.progression",
	max: TOURNAMENT.MAX_BRACKETS_PER_TOURNAMENT,
	field: progressionEntryFieldset,
	addable: false,
});

/** Standalone schema for forms that edit only the bracket progression (tournament admin page). */
export const bracketProgressionFormSchema = v.pipe(
	v.object({
		brackets: bracketsFormField,
		progression: progressionFormField,
	}),
	superRefine((data, ctx) => {
		validateBracketProgressionFormValues(data.brackets, data.progression, ctx);
	}),
);

/** Form field values of a new tournament's single starting bracket. Used to seed form default values. */
export function defaultBracketsFormValues(): {
	brackets: BracketFormValue[];
	progression: ProgressionFormValue[];
} {
	return {
		brackets: [{ ...newBracketFormValue(), name: "Main Bracket" }],
		progression: [{ source: "SIGN_UP", sources: [newProgressionSource()] }],
	};
}

/** Form field values of a freshly added bracket, double elimination with the format defaults. */
export function newBracketFormValue(): BracketFormValue {
	return {
		name: "",
		type: "double_elimination",
		tiebreakers: [],
		skippedRounds: [],
		eliminationGroupCount: "1",
		teamsPerGroup: String(TOURNAMENT.RR_DEFAULT_TEAM_COUNT_PER_GROUP),
		hasAbDivisions: false,
		groupCount: String(TOURNAMENT.SWISS_DEFAULT_GROUP_COUNT),
		roundCount: String(TOURNAMENT.SWISS_DEFAULT_ROUND_COUNT),
		earlyAdvance: false,
		advanceThreshold: String(SWISS_DEFAULT_ADVANCE_THRESHOLD),
		startTime: null,
		requiresCheckIn: false,
	};
}

/** Progression entry of a newly added bracket: a follow-up sourcing teams from the first bracket. */
export function newFollowUpProgressionEntry(): ProgressionFormValue {
	return { source: "BRACKET", sources: [newProgressionSource()] };
}

/** Source form field value of a bracket that takes its teams from the first bracket. */
export function newProgressionSource(): ProgressionSourceFormValue {
	return { bracketIdx: "0", placements: "" };
}

/**
 * Converts the `brackets` + `progression` form values into {@link Progression.InputBracket} format ready for validation.
 * Given `tournamentStartTime`, a bracket start time at or before it is dropped, as such a bracket simply starts with the tournament.
 */
export function formValuesToInputBrackets(
	brackets: BracketFormValue[],
	progression: ProgressionFormValue[],
	{ tournamentStartTime }: { tournamentStartTime?: Date } = {},
): Progression.InputBracket[] {
	return brackets.map((bracket, bracketIdx) => {
		const entry = progression[bracketIdx];
		const isFollowUp = bracketIdx > 0 && entry?.source === "BRACKET";

		if (!isFollowUp) {
			return {
				id: String(bracketIdx),
				name: bracket.name,
				type: bracket.type,
				settings: settingsFromFormValues(bracket, true),
				requiresCheckIn: false,
			};
		}

		return {
			id: String(bracketIdx),
			name: bracket.name,
			type: bracket.type,
			settings: settingsFromFormValues(bracket, false),
			requiresCheckIn: bracket.requiresCheckIn,
			startTime:
				bracket.startTime &&
				(!tournamentStartTime || bracket.startTime > tournamentStartTime)
					? bracket.startTime
					: undefined,
			sources: entry.sources.map((source) => ({
				bracketId: source.bracketIdx,
				placements: sourceBracketHasEarlyAdvance(brackets, source)
					? ""
					: (source.placements ?? ""),
			})),
		};
	});
}

/** Converts stored bracket progression into the `brackets` + `progression` form field values. */
export function progressionToFormValues(
	progression: Progression.ParsedBracket[],
): {
	brackets: BracketFormValue[];
	progression: ProgressionFormValue[];
} {
	const input = Progression.validatedBracketsToInputFormat(progression);

	return {
		brackets: input.map((bracket) => ({
			name: bracket.name,
			type: bracket.type,
			tiebreakers: customTiebreakerOrder(
				bracket.type,
				bracket.settings.tiebreakers,
			),
			skippedRounds: bracket.settings.skippedRounds ?? [],
			eliminationGroupCount: String(
				isEliminationType(bracket.type)
					? (bracket.settings.groupCount ?? 1)
					: 1,
			),
			teamsPerGroup: String(
				bracket.settings.teamsPerGroup ??
					TOURNAMENT.RR_DEFAULT_TEAM_COUNT_PER_GROUP,
			),
			hasAbDivisions: Boolean(bracket.settings.hasAbDivisions),
			groupCount: String(
				!isEliminationType(bracket.type)
					? (bracket.settings.groupCount ??
							TOURNAMENT.SWISS_DEFAULT_GROUP_COUNT)
					: TOURNAMENT.SWISS_DEFAULT_GROUP_COUNT,
			),
			roundCount: String(
				bracket.settings.roundCount ?? TOURNAMENT.SWISS_DEFAULT_ROUND_COUNT,
			),
			earlyAdvance: typeof bracket.settings.advanceThreshold === "number",
			advanceThreshold: String(
				bracket.settings.advanceThreshold ?? SWISS_DEFAULT_ADVANCE_THRESHOLD,
			),
			startTime: bracket.startTime ?? null,
			requiresCheckIn: bracket.requiresCheckIn,
		})),
		progression: input.map((bracket) => ({
			source: bracket.sources ? "BRACKET" : "SIGN_UP",
			sources: bracket.sources?.length
				? bracket.sources.map((source) => ({
						bracketIdx: source.bracketId,
						placements: source.placements,
					}))
				: [newProgressionSource()],
		})),
	};
}

/** Moves every bracket start time by `offsetMs`, e.g. by as much as a copied tournament's start time moved. */
export function shiftBracketStartTimes(
	brackets: BracketFormValue[],
	offsetMs: number,
): BracketFormValue[] {
	return brackets.map((bracket) =>
		bracket.startTime
			? { ...bracket, startTime: addMilliseconds(bracket.startTime, offsetMs) }
			: bracket,
	);
}

/** Whether the source bracket advances teams via a Swiss early advance threshold (so placements are not specified). */
export function sourceBracketHasEarlyAdvance(
	brackets: BracketFormValue[],
	source: ProgressionSourceFormValue,
) {
	const sourceBracket = brackets[Number(source.bracketIdx)];
	return sourceBracket?.type === "swiss" && sourceBracket.earlyAdvance;
}

/** Validates `brackets` + `progression` via {@link Progression.validatedBrackets}, attaching each error to the closest field. */
export function validateBracketProgressionFormValues(
	brackets: BracketFormValue[],
	progression: ProgressionFormValue[],
	ctx: ValidationCtx,
) {
	for (const [bracketIdx, bracket] of brackets.entries()) {
		if (
			(bracket.type === "round_robin" || bracket.type === "swiss") &&
			bracket.tiebreakers.length > 0 &&
			!Tiebreakers.isValidOrder(bracket.type, bracket.tiebreakers)
		) {
			ctx.addIssue({
				message: "forms:errors.invalidTiebreakerOrder",
				path: ["brackets", bracketIdx, "tiebreakers"],
			});
			return;
		}
	}

	for (const [entryIdx, entry] of progression.entries()) {
		if (entryIdx === 0 || entry.source !== "BRACKET") continue;

		for (const [sourceRowIdx, source] of entry.sources.entries()) {
			const sourceIdx = Number(source.bracketIdx);
			if (
				!Number.isInteger(sourceIdx) ||
				String(sourceIdx) !== source.bracketIdx ||
				sourceIdx < 0 ||
				sourceIdx >= brackets.length ||
				sourceIdx === entryIdx
			) {
				ctx.addIssue({
					message: "forms:errors.invalidSourceBracket",
					path: [
						"progression",
						entryIdx,
						"sources",
						sourceRowIdx,
						"bracketIdx",
					],
				});
				return;
			}
		}
	}

	const validated = Progression.validatedBrackets(
		formValuesToInputBrackets(brackets, progression),
	);
	if (!Progression.isError(validated)) return;

	for (const path of progressionErrorPaths(validated)) {
		ctx.addIssue({
			message:
				validated.type === "PLACEMENT_TOO_HIGH"
					? "forms:errors.placementTooHigh"
					: `tournament:progression.error.${validated.type}`,
			path,
		});
	}
}

function progressionErrorPaths(
	error: Progression.ValidationError,
): Array<Array<string | number>> {
	switch (error.type) {
		case "NAME_MISSING":
			return [["brackets", error.bracketIdx, "name"]];
		case "DUPLICATE_BRACKET_NAME":
			return error.bracketIdxs.map((idx) => ["brackets", idx, "name"]);
		case "SWISS_EARLY_ADVANCE_NO_DESTINATION":
			return [["brackets", error.bracketIdx, "earlyAdvance"]];
		case "AB_DIVISIONS_NOT_ROUND_ROBIN":
		case "AB_DIVISIONS_NOT_STARTING":
		case "AB_DIVISIONS_ODD_TEAMS_PER_GROUP":
			return [["brackets", error.bracketIdx, "hasAbDivisions"]];
		case "INVALID_SKIPPED_ROUNDS":
			return [["brackets", error.bracketIdx, "skippedRounds"]];
		case "INVALID_GROUP_COUNT":
			return [["brackets", error.bracketIdx, "eliminationGroupCount"]];
		case "SAME_PLACEMENT_TO_MULTIPLE_BRACKETS":
		case "GAP_IN_PLACEMENTS":
		case "CYCLIC_PROGRESSION":
			return error.bracketIdxs.map((idx) => ["progression", idx, "sources"]);
		// the error only identifies the bracket, not which of its sources, so it attaches to the sources list
		case "PLACEMENTS_PARSE_ERROR":
		case "TOO_MANY_PLACEMENTS":
		case "PLACEMENT_TOO_HIGH":
		case "NEGATIVE_PROGRESSION":
		case "MIXED_POSITIVE_NEGATIVE_PLACEMENTS":
		case "DUPLICATE_SOURCE_BRACKET":
		case "EMPTY_PLACEMENTS_ON_NON_SWISS":
		case "MERGED_STARTING_BRACKETS":
			return [["progression", error.bracketIdx, "sources"]];
		default:
			assertUnreachable(error);
	}
}

function settingsFromFormValues(
	bracket: BracketFormValue,
	isStartingBracket: boolean,
): TournamentStageSettings {
	switch (bracket.type) {
		case "single_elimination":
		case "double_elimination":
			return {
				...(Number(bracket.eliminationGroupCount) > 1
					? { groupCount: Number(bracket.eliminationGroupCount) }
					: {}),
				...(bracket.skippedRounds.length > 0
					? { skippedRounds: bracket.skippedRounds }
					: {}),
			};
		case "round_robin":
			return {
				teamsPerGroup: Number(bracket.teamsPerGroup),
				...tiebreakerOrderSetting("round_robin", bracket.tiebreakers),
				...(isStartingBracket && bracket.hasAbDivisions
					? { hasAbDivisions: true }
					: {}),
			};
		case "swiss":
			return {
				groupCount: Number(bracket.groupCount),
				roundCount: Number(bracket.roundCount),
				...tiebreakerOrderSetting("swiss", bracket.tiebreakers),
				...(bracket.earlyAdvance
					? { advanceThreshold: Number(bracket.advanceThreshold) }
					: {}),
			};
		default:
			assertUnreachable(bracket.type);
	}
}

function tiebreakerOrderSetting(
	type: "round_robin" | "swiss",
	order: TournamentTiebreaker[],
): Pick<TournamentStageSettings, "tiebreakers"> {
	if (order.length === 0) return {};

	const selected = Tiebreakers.orderableForStage(type, order).map(
		({ id }) => id,
	);

	return { tiebreakers: selected };
}

function customTiebreakerOrder(
	type: Tables["TournamentStage"]["type"],
	order?: readonly TournamentTiebreaker[] | null,
): TournamentTiebreaker[] {
	if (!order?.length) return [];

	const selected = Tiebreakers.orderableForStage(type, order).map(
		({ id }) => id,
	);

	return selected;
}
