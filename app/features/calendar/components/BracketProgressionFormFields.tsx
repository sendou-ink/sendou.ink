import {
	closestCenter,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
	arrayMove,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { InfoPopover } from "~/components/InfoPopover";
import type { SkippableRound, TournamentTiebreaker } from "~/db/tables-json";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import * as Tiebreakers from "~/features/tournament-bracket/core/Bracket/Tiebreakers";
import * as Swiss from "~/features/tournament-bracket/core/engine/swiss/team-status";
import { isEliminationType } from "~/features/tournament-bracket/tournament-bracket-utils";
import { FormField } from "~/form/FormField";
import {
	FormFieldGroup,
	FormFieldWrapper,
} from "~/form/fields/FormFieldWrapper";
import { useFormFieldContext, useFormValue } from "~/form/SendouForm";
import type {
	ArrayItemRenderContext,
	CustomFieldRenderProps,
} from "~/form/types";
import { labelId } from "~/form/utils";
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

export function BracketProgressionFormFields({
	isInvitational,
	disabledBracketIdxs = [],
	isTournamentInProgress = false,
}: {
	isInvitational: boolean;
	/** Idxs of brackets that have already started and can no longer be edited or deleted. */
	disabledBracketIdxs?: number[];
	/** In progress: which brackets are starting brackets can no longer change. */
	isTournamentInProgress?: boolean;
}) {
	const { values, setValue } = useFormFieldContext();
	const brackets = (values.brackets ?? []) as BracketFormValue[];
	const progression = (values.progression ?? []) as ProgressionFormValue[];

	// the array field only reports the new value, so the removed bracket is found by reference diffing
	const handleBracketsChanged = (newValue: unknown) => {
		const newBrackets = newValue as BracketFormValue[];

		if (newBrackets.length > progression.length) {
			setValue("progression", [
				...progression,
				...Array.from(
					{ length: newBrackets.length - progression.length },
					newFollowUpProgressionEntry,
				),
			]);
			return;
		}

		if (newBrackets.length < progression.length) {
			const removedIdx = brackets.findIndex(
				(bracket, idx) => newBrackets[idx] !== bracket,
			);
			setValue(
				"progression",
				progressionAfterBracketDelete(
					progression,
					removedIdx === -1 ? progression.length - 1 : removedIdx,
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
					disabledBracketIdxs.every((disabledIdx) => disabledIdx < idx)
				}
				onValueChange={handleBracketsChanged}
			>
				{(renderContext: ArrayItemRenderContext) => (
					<BracketFields
						renderContext={renderContext}
						isDisabled={disabledBracketIdxs.includes(renderContext.index)}
					/>
				)}
			</FormField>
			{brackets.length > 1 ? (
				<FormField name="progression" canRemoveItem={() => false}>
					{(renderContext: ArrayItemRenderContext) => (
						<ProgressionEntryFields
							renderContext={renderContext}
							isInvitational={isInvitational}
							isDisabled={disabledBracketIdxs.includes(renderContext.index)}
							isSourceLocked={
								isTournamentInProgress ||
								disabledBracketIdxs.includes(renderContext.index)
							}
						/>
					)}
				</FormField>
			) : null}
		</>
	);
}

/** Fields of one bracket: name, format and the settings of that format. Follow-ups also get a start time and check-in. */
export function BracketFields({
	renderContext,
	isDisabled,
	onFormatChange,
}: {
	renderContext: ArrayItemRenderContext;
	isDisabled: boolean;
	/** Called after a change to the format or a setting that changes which placements the bracket has. */
	onFormatChange?: () => void;
}) {
	const { t } = useTranslation(["forms"]);
	const { index, itemName, values, setItemField } = renderContext;
	const bracket = values as unknown as BracketFormValue;
	const tiebreakerType = bracket.type;
	const progression = (useFormValue("progression") ??
		[]) as ProgressionFormValue[];

	const isFollowUp = index > 0 && progression[index]?.source === "BRACKET";

	return (
		<div className="stack md items-start">
			<FormField name={`${itemName}.name`} disabled={isDisabled} />
			<FormField
				name={`${itemName}.type`}
				disabled={isDisabled}
				// skippable rounds differ by format
				onValueChange={() => {
					setItemField("skippedRounds", []);
					setItemField("tiebreakers", []);
					onFormatChange?.();
				}}
			/>

			{tiebreakerType === "round_robin" || tiebreakerType === "swiss" ? (
				<FormField name={`${itemName}.tiebreakers`} disabled={isDisabled}>
					{({
						name,
						value,
						onChange,
						error,
						disabled,
					}: CustomFieldRenderProps) => (
						<TiebreakerOrderSettingField
							name={name}
							type={tiebreakerType}
							value={value as TournamentTiebreaker[]}
							onChange={onChange as (value: TournamentTiebreaker[]) => void}
							error={error}
							disabled={disabled}
						/>
					)}
				</FormField>
			) : null}

			{isEliminationType(bracket.type) ? (
				<EliminationFields
					type={bracket.type}
					itemName={itemName}
					isDisabled={isDisabled}
					onFormatChange={onFormatChange}
				/>
			) : null}

			{bracket.type === "round_robin" ? (
				<FormField
					name={`${itemName}.teamsPerGroup`}
					disabled={isDisabled}
					onValueChange={onFormatChange}
					options={(!isFollowUp && bracket.hasAbDivisions
						? TOURNAMENT.RR_AB_DIVISIONS_TEAMS_PER_GROUP_OPTIONS
						: TOURNAMENT.RR_TEAMS_PER_GROUP_OPTIONS
					).map((count) => ({ value: String(count), label: String(count) }))}
				/>
			) : null}

			{bracket.type === "round_robin" && !isFollowUp ? (
				<FormField
					name={`${itemName}.hasAbDivisions`}
					disabled={isDisabled}
					onValueChange={(isSelected) => {
						const teamsPerGroup = Number(bracket.teamsPerGroup);
						const maxWithoutAb = Math.max(
							...TOURNAMENT.RR_TEAMS_PER_GROUP_OPTIONS,
						);

						if (isSelected && teamsPerGroup % 2 !== 0) {
							setItemField("teamsPerGroup", String(teamsPerGroup + 1));
						} else if (!isSelected && teamsPerGroup > maxWithoutAb) {
							setItemField("teamsPerGroup", String(maxWithoutAb));
						}
						onFormatChange?.();
					}}
				/>
			) : null}

			{bracket.type === "swiss" ? (
				<>
					<FormField name={`${itemName}.groupCount`} disabled={isDisabled} />
					<FormField
						name={`${itemName}.roundCount`}
						disabled={isDisabled}
						onValueChange={(newRoundCount) => {
							if (!bracket.earlyAdvance) return;
							if (
								!Swiss.isValidAdvanceThreshold({
									roundCount: Number(newRoundCount),
									advanceThreshold: Number(bracket.advanceThreshold),
								})
							) {
								setItemField("advanceThreshold", DEFAULT_ADVANCE_THRESHOLD);
							}
						}}
					/>
					<FormField name={`${itemName}.earlyAdvance`} disabled={isDisabled} />
				</>
			) : null}

			{bracket.type === "swiss" && bracket.earlyAdvance ? (
				<div>
					<FormField
						name={`${itemName}.advanceThreshold`}
						disabled={isDisabled}
						options={Swiss.validAdvanceThresholdOptions({
							roundCount: Number(bracket.roundCount),
						}).map((threshold) => ({
							value: String(threshold),
							label: String(threshold),
						}))}
					/>
					<FormMessage type="info">
						{t("forms:bottomTexts.advanceThresholdMaxLosses", {
							maxLosses:
								Swiss.eliminationThreshold({
									roundCount: Number(bracket.roundCount),
									advanceThreshold: Number(bracket.advanceThreshold),
								}) - 1,
						})}
					</FormMessage>
				</div>
			) : null}

			{isFollowUp ? (
				<>
					<Divider className={styles.divider} />
					<FormField name={`${itemName}.startTime`} disabled={isDisabled} />
					<FormField
						name={`${itemName}.requiresCheckIn`}
						disabled={isDisabled}
					/>
				</>
			) : null}
		</div>
	);
}

/** @internal */
export function TiebreakerOrderSettingField({
	name,
	type,
	value,
	onChange,
	error,
	disabled,
}: {
	name: string;
	type: "round_robin" | "swiss";
	value: TournamentTiebreaker[];
	onChange: (value: TournamentTiebreaker[]) => void;
	error?: string;
	disabled?: boolean;
}) {
	const { t } = useTranslation(["forms"]);
	const defaults = Tiebreakers.orderableForStage(type).map(({ id }) => id);
	const isDefaultOrder = value.length === 0;
	const order = Tiebreakers.orderableForStage(type, value).map(({ id }) => id);

	const updateOrder = (nextOrder: TournamentTiebreaker[]) => {
		onChange(nextOrder);
	};

	const useDefaultOrder = () => {
		onChange([]);
	};

	const resetOrderList = () => {
		onChange(defaults);
	};

	return (
		<div className="stack sm items-start">
			<label className="stack horizontal sm items-center cursor-pointer">
				<input
					type="checkbox"
					checked={isDefaultOrder}
					disabled={disabled}
					aria-label={t("forms:labels.useDefaultTiebreakerOrder")}
					onChange={(event) => {
						if (event.target.checked) {
							useDefaultOrder();
							return;
						}

						resetOrderList();
					}}
				/>
				<span>{t("forms:labels.useDefaultTiebreakerOrder")}</span>
			</label>

			{!isDefaultOrder ? (
				<div className={styles.tiebreakerOrderPanel}>
					<TiebreakerOrderField
						name={name}
						type={type}
						value={order}
						onChange={updateOrder}
						error={error}
						disabled={disabled}
					/>
					<SendouButton
						variant="minimal"
						size="small"
						isDisabled={disabled}
						onClick={resetOrderList}
					>
						{t("forms:labels.resetTiebreakerOrder")}
					</SendouButton>
				</div>
			) : null}
		</div>
	);
}

function TiebreakerOrderField({
	name,
	type,
	value,
	onChange,
	error,
	disabled,
}: {
	name: string;
	type: "round_robin" | "swiss";
	value: TournamentTiebreaker[];
	onChange: (value: TournamentTiebreaker[]) => void;
	error?: string;
	disabled?: boolean;
}) {
	const { t } = useTranslation(["forms"]);
	const groupId = React.useId();
	const order = Tiebreakers.orderableForStage(type, value).map(
		({ id: tiebreakerId }) => tiebreakerId,
	);
	const sensors = useSensors(
		useSensor(PointerSensor, {
			activationConstraint: { distance: 8 },
		}),
		useSensor(TouchSensor, {
			activationConstraint: { delay: 200, tolerance: 5 },
		}),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);
	const handleDragEnd = ({ active, over }: DragEndEvent) => {
		if (!over || active.id === over.id) return;

		const activeId = order.find((id) => id === active.id);
		const overId = order.find((id) => id === over.id);
		if (activeId === undefined || overId === undefined) return;

		const activeIndex = order.indexOf(activeId);
		const overIndex = order.indexOf(overId);

		onChange(arrayMove(order, activeIndex, overIndex));
	};

	return (
		<FormFieldWrapper
			id={groupId}
			name={name}
			label="forms:labels.tiebreakerOrder"
			error={error}
			bottomText="forms:bottomTexts.tiebreakerOrder"
			isGroup
		>
			<FormFieldGroup
				labelledBy={labelId(groupId)}
				name={name}
				error={error}
				bottomText="forms:bottomTexts.tiebreakerOrder"
				className={styles.tiebreakers}
			>
				<DndContext
					sensors={sensors}
					collisionDetection={closestCenter}
					modifiers={[restrictToVerticalAxis]}
					onDragEnd={handleDragEnd}
				>
					<SortableContext items={order} strategy={verticalListSortingStrategy}>
						{order.map((tiebreakerId, index) => (
							<SortableTiebreaker
								key={tiebreakerId}
								id={tiebreakerId}
								label={t(`forms:options.tiebreaker.${tiebreakerId}`)}
								index={index}
								count={order.length}
								order={order}
								onChange={onChange}
								disabled={disabled}
							/>
						))}
					</SortableContext>
				</DndContext>
			</FormFieldGroup>
		</FormFieldWrapper>
	);
}

function SortableTiebreaker({
	id,
	label,
	index,
	count,
	order,
	onChange,
	disabled,
}: {
	id: TournamentTiebreaker;
	label: string;
	index: number;
	count: number;
	order: TournamentTiebreaker[];
	onChange: (value: TournamentTiebreaker[]) => void;
	disabled?: boolean;
}) {
	const { t } = useTranslation(["forms"]);
	const {
		attributes,
		listeners,
		setActivatorNodeRef,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id, disabled });

	return (
		<div
			ref={setNodeRef}
			style={{
				transform: CSS.Transform.toString(transform),
				transition,
			}}
			className={clsx(styles.tiebreaker, {
				[styles.isDragging]: isDragging,
			})}
			data-testid="tiebreaker-order-item"
		>
			<SendouButton
				ref={setActivatorNodeRef}
				size="small"
				shape="circle"
				variant="minimal"
				icon={<GripVertical />}
				aria-label={t("forms:labels.dragTiebreaker", { tiebreaker: label })}
				className={styles.dragHandle}
				{...attributes}
				{...listeners}
				isDisabled={disabled}
			/>
			<span className={styles.tiebreakerName}>{label}</span>
			<SendouButton
				size="small"
				shape="circle"
				variant="minimal"
				icon={<ChevronUp />}
				aria-label={t("forms:labels.moveTiebreakerUp", {
					tiebreaker: label,
				})}
				isDisabled={disabled || index === 0}
				onClick={() => onChange(arrayMove(order, index, index - 1))}
			/>
			<SendouButton
				size="small"
				shape="circle"
				variant="minimal"
				icon={<ChevronDown />}
				aria-label={t("forms:labels.moveTiebreakerDown", {
					tiebreaker: label,
				})}
				isDisabled={disabled || index === count - 1}
				onClick={() => onChange(arrayMove(order, index, index + 1))}
			/>
		</div>
	);
}

/** Groups and rounds played of a single or double elimination bracket. */
function EliminationFields({
	type,
	itemName,
	isDisabled,
	onFormatChange,
}: {
	type: "single_elimination" | "double_elimination";
	itemName: string;
	isDisabled: boolean;
	onFormatChange?: () => void;
}) {
	return (
		<>
			<FormField
				name={`${itemName}.eliminationGroupCount`}
				disabled={isDisabled}
				onValueChange={onFormatChange}
			/>
			<FormField
				name={`${itemName}.skippedRounds`}
				disabled={isDisabled}
				onValueChange={onFormatChange}
			>
				{({
					name,
					value,
					onChange,
					error,
					disabled,
				}: CustomFieldRenderProps) => (
					<RoundsPlayedChecklist
						name={name}
						type={type}
						skipped={value as SkippableRound[]}
						onChange={onChange}
						error={error}
						disabled={disabled}
					/>
				)}
			</FormField>
		</>
	);
}

function ProgressionEntryFields({
	renderContext,
	isInvitational,
	isDisabled,
	isSourceLocked,
}: {
	renderContext: ArrayItemRenderContext;
	isInvitational: boolean;
	isDisabled: boolean;
	isSourceLocked: boolean;
}) {
	const { t } = useTranslation(["forms"]);
	const { index, itemName, values, setItemField } = renderContext;
	const entry = values as unknown as ProgressionFormValue;
	const brackets = (useFormValue("brackets") ?? []) as BracketFormValue[];
	const sources = entry.sources ?? [];

	const isFirstBracket = index === 0;

	// a new row defaults to the first bracket, usually already a source, so it moves to the first one not sourced yet
	const handleSourcesChanged = (newValue: unknown) => {
		const newSources = newValue as ProgressionSourceFormValue[];
		if (newSources.length <= sources.length) return;

		const usedBracketIdxs = new Set(
			newSources.slice(0, -1).map((source) => source.bracketIdx),
		);
		const unusedBracketIdx = brackets.findIndex(
			(_, bracketIdx) =>
				bracketIdx !== index && !usedBracketIdxs.has(String(bracketIdx)),
		);
		if (unusedBracketIdx === -1) return;

		setItemField(
			"sources",
			newSources.map((source, sourceIdx) =>
				sourceIdx === newSources.length - 1
					? { ...source, bracketIdx: String(unusedBracketIdx) }
					: source,
			),
		);
	};

	return (
		<div className="stack md items-start">
			{brackets[index]?.name ? (
				<div className="text-sm font-semi-bold">{brackets[index].name}</div>
			) : null}
			<FormField
				name={`${itemName}.source`}
				disabled={isFirstBracket || isSourceLocked}
			/>
			{!isFirstBracket && entry.source === "BRACKET" ? (
				<FormField
					name={`${itemName}.sources`}
					disabled={isDisabled}
					onValueChange={handleSourcesChanged}
				>
					{(sourceRenderContext: ArrayItemRenderContext) => (
						<SourceFields
							renderContext={sourceRenderContext}
							destinationBracketIdx={index}
							isDisabled={isDisabled}
						/>
					)}
				</FormField>
			) : (
				<FormMessage type="info">
					{isInvitational
						? t("forms:progression.addedByOrganizer")
						: t("forms:progression.joinFromSignUp")}
				</FormMessage>
			)}
		</div>
	);
}

function SourceFields({
	renderContext,
	destinationBracketIdx,
	isDisabled,
}: {
	renderContext: ArrayItemRenderContext;
	destinationBracketIdx: number;
	isDisabled: boolean;
}) {
	const { index, itemName, values } = renderContext;
	const source = values as unknown as ProgressionSourceFormValue;
	const brackets = (useFormValue("brackets") ?? []) as BracketFormValue[];
	const progression = (useFormValue("progression") ??
		[]) as ProgressionFormValue[];
	const siblingSources = progression[destinationBracketIdx]?.sources ?? [];

	// a bracket can be sourced only once, so the ones taken by other rows are not offered
	const bracketOptions = brackets.flatMap((bracket, bracketIdx) =>
		bracketIdx === destinationBracketIdx ||
		!bracket.name ||
		siblingSources.some(
			(siblingSource, siblingIdx) =>
				siblingIdx !== index && siblingSource.bracketIdx === String(bracketIdx),
		)
			? []
			: [{ value: String(bracketIdx), label: bracket.name }],
	);

	return (
		<div className="stack md items-start">
			<FormField
				name={`${itemName}.bracketIdx`}
				options={bracketOptions}
				disabled={isDisabled}
			/>
			{!sourceBracketHasEarlyAdvance(brackets, source) ? (
				<FormField
					name={`${itemName}.placements`}
					disabled={isDisabled}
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
			<div className={styles.syntaxExample}>
				<code className={styles.syntaxCode}>1,2,3</code>
				<span className={styles.syntaxExplanation}>Places 1, 2 and 3</span>
			</div>
			<div className={styles.syntaxExample}>
				<code className={styles.syntaxCode}>1-4</code>
				<span className={styles.syntaxExplanation}>Places 1 to 4</span>
			</div>
			<div className={styles.syntaxExample}>
				<code className={styles.syntaxCode}>5+</code>
				<span className={styles.syntaxExplanation}>
					Place 5 and every place after
				</span>
			</div>
			<div className={styles.syntaxExample}>
				<code className={styles.syntaxCode}>-1,-2</code>
				<span className={styles.syntaxExplanation}>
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
