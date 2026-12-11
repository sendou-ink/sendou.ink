// twin-of: BracketProgressionFormFields.tsx@50fb7b76c0ac
import { Divider } from "~/components/Divider";
import { FormMessage } from "~/components/FormMessage";
import { InfoPopover } from "~/components/InfoPopover";
import type { SkippableRound } from "~/db/tables-json";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import * as Swiss from "~/features/tournament-bracket/core/engine/swiss/team-status";
import { isEliminationType } from "~/features/tournament-bracket/tournament-bracket-utils";
import { FormField } from "~/form/FormField";
import { useFormFieldContext, useFormValue } from "~/form/SendouForm";
import type {
	ArrayItemRenderContext,
	CustomFieldRenderProps,
} from "~/form/types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	type BracketFormValue,
	newFollowUpProgressionEntry,
	newProgressionSource,
	type ProgressionFormValue,
	type ProgressionSourceFormValue,
	sourceBracketHasEarlyAdvance,
} from "../calendar-progression-form";
import styles from "./BracketProgressionFormFields.module.css";
import { RoundsPlayedChecklist } from "./RoundsPlayedChecklist";

const DEFAULT_ADVANCE_THRESHOLD = "3";

export function BracketProgressionFormFields(props: {
	isInvitational: boolean;
	/** Idxs of brackets that have already started and can no longer be edited or deleted. */
	disabledBracketIdxs?: number[];
	/** In progress: which brackets are starting brackets can no longer change. */
	isTournamentInProgress?: boolean;
}) {
	const { setValue } = useFormFieldContext();
	const bracketsValue = useFormValue("brackets");
	const progressionValue = useFormValue("progression");
	const brackets = () => (bracketsValue() ?? []) as BracketFormValue[];
	const progression = () =>
		(progressionValue() ?? []) as ProgressionFormValue[];
	const disabledBracketIdxs = () => props.disabledBracketIdxs ?? [];

	// the array field only reports the new value, so the removed bracket is found by reference diffing
	// (reads here still see the values from before the change, which is what the diffing needs)
	const handleBracketsChanged = (newValue: unknown) => {
		const newBrackets = newValue as BracketFormValue[];
		const currentProgression = progression();

		if (newBrackets.length > currentProgression.length) {
			setValue("progression", [
				...currentProgression,
				...Array.from(
					{ length: newBrackets.length - currentProgression.length },
					newFollowUpProgressionEntry,
				),
			]);
			return;
		}

		if (newBrackets.length < currentProgression.length) {
			const removedIdx = brackets().findIndex(
				(bracket, idx) => newBrackets[idx] !== bracket,
			);
			setValue(
				"progression",
				progressionAfterBracketDelete(
					currentProgression,
					removedIdx === -1 ? currentProgression.length - 1 : removedIdx,
				).slice(0, Math.max(newBrackets.length, 1)),
			);
		}
	};

	return (
		<>
			<FormField
				name="brackets"
				// removing shifts later idxs, so brackets before a started one must stay to keep its idx
				// (and disabledBracketIdxs) stable, matching the server's guard
				canRemoveItem={(_, idx) =>
					idx !== 0 &&
					disabledBracketIdxs().every((disabledIdx) => disabledIdx < idx)
				}
				onValueChange={handleBracketsChanged}
			>
				{(renderContext: ArrayItemRenderContext) => (
					<BracketFields
						renderContext={renderContext}
						isDisabled={disabledBracketIdxs().includes(renderContext.index)}
					/>
				)}
			</FormField>
			{brackets().length > 1 ? (
				<FormField name="progression" canRemoveItem={() => false}>
					{(renderContext: ArrayItemRenderContext) => (
						<ProgressionEntryFields
							renderContext={renderContext}
							isInvitational={props.isInvitational}
							isDisabled={disabledBracketIdxs().includes(renderContext.index)}
							isSourceLocked={
								(props.isTournamentInProgress ?? false) ||
								disabledBracketIdxs().includes(renderContext.index)
							}
						/>
					)}
				</FormField>
			) : null}
		</>
	);
}

/** Fields of one bracket: name, format and the settings of that format. Follow-ups also get a start time and check-in. */
export function BracketFields(props: {
	renderContext: ArrayItemRenderContext;
	isDisabled: boolean;
	/** Called after a change to the format or a setting that changes which placements the bracket has. */
	onFormatChange?: () => void;
}) {
	const { t } = useTranslation(["forms"]);
	const progressionValue = useFormValue("progression");
	const itemName = () => props.renderContext.itemName;
	const bracket = () =>
		props.renderContext.values as unknown as BracketFormValue;
	const progression = () =>
		(progressionValue() ?? []) as ProgressionFormValue[];

	const isFollowUp = () =>
		props.renderContext.index > 0 &&
		progression()[props.renderContext.index]?.source === "BRACKET";

	return (
		<div class="stack md items-start">
			<FormField name={`${itemName()}.name`} disabled={props.isDisabled} />
			<FormField
				name={`${itemName()}.type`}
				disabled={props.isDisabled}
				// skippable rounds differ by format
				onValueChange={() => {
					props.renderContext.setItemField("skippedRounds", []);
					props.onFormatChange?.();
				}}
			/>

			{isEliminationType(bracket().type) ? (
				<EliminationFields
					type={bracket().type as "single_elimination" | "double_elimination"}
					itemName={itemName()}
					isDisabled={props.isDisabled}
					onFormatChange={props.onFormatChange}
				/>
			) : null}

			{bracket().type === "round_robin" ? (
				<FormField
					name={`${itemName()}.teamsPerGroup`}
					disabled={props.isDisabled}
					onValueChange={props.onFormatChange}
					options={(!isFollowUp() && bracket().hasAbDivisions
						? TOURNAMENT.RR_AB_DIVISIONS_TEAMS_PER_GROUP_OPTIONS
						: TOURNAMENT.RR_TEAMS_PER_GROUP_OPTIONS
					).map((count) => ({ value: String(count), label: String(count) }))}
				/>
			) : null}

			{bracket().type === "round_robin" && !isFollowUp() ? (
				<FormField
					name={`${itemName()}.hasAbDivisions`}
					disabled={props.isDisabled}
					onValueChange={(isSelected) => {
						const teamsPerGroup = Number(bracket().teamsPerGroup);
						const maxWithoutAb = Math.max(
							...TOURNAMENT.RR_TEAMS_PER_GROUP_OPTIONS,
						);

						if (isSelected && teamsPerGroup % 2 !== 0) {
							props.renderContext.setItemField(
								"teamsPerGroup",
								String(teamsPerGroup + 1),
							);
						} else if (!isSelected && teamsPerGroup > maxWithoutAb) {
							props.renderContext.setItemField(
								"teamsPerGroup",
								String(maxWithoutAb),
							);
						}
						props.onFormatChange?.();
					}}
				/>
			) : null}

			{bracket().type === "swiss" ? (
				<>
					<FormField
						name={`${itemName()}.groupCount`}
						disabled={props.isDisabled}
					/>
					<FormField
						name={`${itemName()}.roundCount`}
						disabled={props.isDisabled}
						onValueChange={(newRoundCount) => {
							if (!bracket().earlyAdvance) return;
							if (
								!Swiss.isValidAdvanceThreshold({
									roundCount: Number(newRoundCount),
									advanceThreshold: Number(bracket().advanceThreshold),
								})
							) {
								props.renderContext.setItemField(
									"advanceThreshold",
									DEFAULT_ADVANCE_THRESHOLD,
								);
							}
						}}
					/>
					<FormField
						name={`${itemName()}.earlyAdvance`}
						disabled={props.isDisabled}
					/>
				</>
			) : null}

			{bracket().type === "swiss" && bracket().earlyAdvance ? (
				<div>
					<FormField
						name={`${itemName()}.advanceThreshold`}
						disabled={props.isDisabled}
						options={Swiss.validAdvanceThresholdOptions({
							roundCount: Number(bracket().roundCount),
						}).map((threshold) => ({
							value: String(threshold),
							label: String(threshold),
						}))}
					/>
					<FormMessage type="info">
						{t("forms:bottomTexts.advanceThresholdMaxLosses", {
							maxLosses:
								Swiss.eliminationThreshold({
									roundCount: Number(bracket().roundCount),
									advanceThreshold: Number(bracket().advanceThreshold),
								}) - 1,
						})}
					</FormMessage>
				</div>
			) : null}

			{isFollowUp() ? (
				<>
					<Divider class={styles.divider} />
					<FormField
						name={`${itemName()}.startTime`}
						disabled={props.isDisabled}
					/>
					<FormField
						name={`${itemName()}.requiresCheckIn`}
						disabled={props.isDisabled}
					/>
				</>
			) : null}
		</div>
	);
}

/** Groups and rounds played of a single or double elimination bracket. */
function EliminationFields(props: {
	type: "single_elimination" | "double_elimination";
	itemName: string;
	isDisabled: boolean;
	onFormatChange?: () => void;
}) {
	return (
		<>
			<FormField
				name={`${props.itemName}.eliminationGroupCount`}
				disabled={props.isDisabled}
				onValueChange={props.onFormatChange}
			/>
			<FormField
				name={`${props.itemName}.skippedRounds`}
				disabled={props.isDisabled}
				onValueChange={props.onFormatChange}
			>
				{(fieldProps: CustomFieldRenderProps) => (
					<RoundsPlayedChecklist
						name={fieldProps.name}
						type={props.type}
						skipped={fieldProps.value as SkippableRound[]}
						onChange={fieldProps.onChange}
						error={fieldProps.error}
						disabled={fieldProps.disabled}
					/>
				)}
			</FormField>
		</>
	);
}

function ProgressionEntryFields(props: {
	renderContext: ArrayItemRenderContext;
	isInvitational: boolean;
	isDisabled: boolean;
	isSourceLocked: boolean;
}) {
	const { t } = useTranslation(["forms"]);
	const bracketsValue = useFormValue("brackets");
	const index = () => props.renderContext.index;
	const itemName = () => props.renderContext.itemName;
	const entry = () =>
		props.renderContext.values as unknown as ProgressionFormValue;
	const brackets = () => (bracketsValue() ?? []) as BracketFormValue[];

	const isFirstBracket = () => index() === 0;

	// a new row defaults to the first bracket, usually already a source, so it moves to the first one not sourced yet
	const handleSourcesChanged = (newValue: unknown) => {
		const sources = entry().sources ?? [];
		const newSources = newValue as ProgressionSourceFormValue[];
		if (newSources.length <= sources.length) return;

		const usedBracketIdxs = new Set(
			newSources.slice(0, -1).map((source) => source.bracketIdx),
		);
		const unusedBracketIdx = brackets().findIndex(
			(_, bracketIdx) =>
				bracketIdx !== index() && !usedBracketIdxs.has(String(bracketIdx)),
		);
		if (unusedBracketIdx === -1) return;

		props.renderContext.setItemField(
			"sources",
			newSources.map((source, sourceIdx) =>
				sourceIdx === newSources.length - 1
					? { ...source, bracketIdx: String(unusedBracketIdx) }
					: source,
			),
		);
	};

	return (
		<div class="stack md items-start">
			{brackets()[index()]?.name ? (
				<div class="text-sm font-semi-bold">{brackets()[index()].name}</div>
			) : null}
			<FormField
				name={`${itemName()}.source`}
				disabled={isFirstBracket() || props.isSourceLocked}
			/>
			{!isFirstBracket() && entry().source === "BRACKET" ? (
				<FormField
					name={`${itemName()}.sources`}
					disabled={props.isDisabled}
					onValueChange={handleSourcesChanged}
				>
					{(sourceRenderContext: ArrayItemRenderContext) => (
						<SourceFields
							renderContext={sourceRenderContext}
							destinationBracketIdx={index()}
							isDisabled={props.isDisabled}
						/>
					)}
				</FormField>
			) : (
				<FormMessage type="info">
					{props.isInvitational
						? t("forms:progression.addedByOrganizer")
						: t("forms:progression.joinFromSignUp")}
				</FormMessage>
			)}
		</div>
	);
}

function SourceFields(props: {
	renderContext: ArrayItemRenderContext;
	destinationBracketIdx: number;
	isDisabled: boolean;
}) {
	const bracketsValue = useFormValue("brackets");
	const progressionValue = useFormValue("progression");
	const source = () =>
		props.renderContext.values as unknown as ProgressionSourceFormValue;
	const brackets = () => (bracketsValue() ?? []) as BracketFormValue[];

	// a bracket can be sourced only once, so the ones taken by other rows are not offered
	const bracketOptions = () => {
		const siblingSources =
			((progressionValue() ?? []) as ProgressionFormValue[])[
				props.destinationBracketIdx
			]?.sources ?? [];

		return brackets().flatMap((bracket, bracketIdx) =>
			bracketIdx === props.destinationBracketIdx ||
			!bracket.name ||
			siblingSources.some(
				(siblingSource, siblingIdx) =>
					siblingIdx !== props.renderContext.index &&
					siblingSource.bracketIdx === String(bracketIdx),
			)
				? []
				: [{ value: String(bracketIdx), label: bracket.name }],
		);
	};

	return (
		<div class="stack md items-start">
			<FormField
				name={`${props.renderContext.itemName}.bracketIdx`}
				options={bracketOptions()}
				disabled={props.isDisabled}
			/>
			{!sourceBracketHasEarlyAdvance(brackets(), source()) ? (
				<FormField
					name={`${props.renderContext.itemName}.placements`}
					disabled={props.isDisabled}
					labelPopover={<PlacementsSyntaxPopover />}
				/>
			) : null}
		</div>
	);
}

/** Explains the syntax of the placements input. */
function PlacementsSyntaxPopover() {
	return (
		<InfoPopover tiny>
			<div>
				Which teams of the source bracket move to this bracket. Examples:
			</div>
			<div class={styles.syntaxExample}>
				<code class={styles.syntaxCode}>1,2,3</code>
				<span class={styles.syntaxExplanation}>Places 1, 2 and 3</span>
			</div>
			<div class={styles.syntaxExample}>
				<code class={styles.syntaxCode}>1-4</code>
				<span class={styles.syntaxExplanation}>Places 1 to 4</span>
			</div>
			<div class={styles.syntaxExample}>
				<code class={styles.syntaxCode}>5+</code>
				<span class={styles.syntaxExplanation}>
					Place 5 and every place after
				</span>
			</div>
			<div class={styles.syntaxExample}>
				<code class={styles.syntaxCode}>-1,-2</code>
				<span class={styles.syntaxExplanation}>
					Teams eliminated in (losers) rounds 1 & 2 (elimination brackets only)
				</span>
			</div>
		</InfoPopover>
	);
}

function progressionAfterBracketDelete(
	progression: ProgressionFormValue[],
	deletedIdx: number,
): ProgressionFormValue[] {
	return progression
		.filter((_, idx) => idx !== deletedIdx)
		.map((entry) => ({
			...entry,
			// sources of the deleted bracket are dropped, the rest shift down with it
			sources: withFallbackSource(
				(entry.sources ?? [])
					.filter((source) => Number(source.bracketIdx) !== deletedIdx)
					.map((source) => {
						const sourceIdx = Number(source.bracketIdx);
						return sourceIdx > deletedIdx
							? { ...source, bracketIdx: String(sourceIdx - 1) }
							: source;
					}),
			),
		}));
}

function withFallbackSource(sources: ProgressionSourceFormValue[]) {
	if (sources.length === 0) return [newProgressionSource()];

	return sources;
}
