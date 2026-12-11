// twin-of: RoundsPlayedChecklist.tsx@d49fef157872
import { createUniqueId, For } from "solid-js";
import type { SkippableRound } from "~/db/tables-json";
import * as SkippedRounds from "~/features/tournament-bracket/core/SkippedRounds";
import {
	FormFieldGroup,
	FormFieldWrapper,
} from "~/form/fields/FormFieldWrapper";
import { ariaAttributes, labelId } from "~/form/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./RoundsPlayedChecklist.module.css";

/**
 * The named rounds of an elimination bracket, unchecking one leaves it (and every round fed by it) unplayed.
 * Checking a round that is unplayed because of another one plays that one too.
 */
export function RoundsPlayedChecklist(props: {
	name: string;
	type: "single_elimination" | "double_elimination";
	skipped: SkippableRound[];
	onChange: (skipped: SkippableRound[]) => void;
	error?: string;
	disabled?: boolean;
}) {
	const { t } = useTranslation(["forms"]);
	const id = createUniqueId();
	const ariaInvalid = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: "forms:bottomTexts.roundsPlayed",
		})["aria-invalid"];

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label="forms:labels.roundsPlayed"
			error={props.error}
			bottomText="forms:bottomTexts.roundsPlayed"
			isGroup
		>
			<FormFieldGroup
				labelledBy={labelId(id)}
				name={props.name}
				error={props.error}
				bottomText="forms:bottomTexts.roundsPlayed"
				class="stack sm items-start"
			>
				<For each={SkippedRounds.SKIPPABLE_ROUNDS[props.type]}>
					{(round) => {
						const isPlayed = () => !props.skipped.includes(round);
						const skippedPrerequisite = () =>
							SkippedRounds.prerequisitesOf(round).find((prerequisite) =>
								props.skipped.includes(prerequisite),
							);

						return (
							<div class={styles.round}>
								<div class="stack horizontal sm items-center">
									<input
										type="checkbox"
										id={`${id}-${round}`}
										checked={isPlayed()}
										disabled={props.disabled}
										aria-invalid={ariaInvalid()}
										onChange={(event) =>
											props.onChange(
												event.currentTarget.checked
													? SkippedRounds.withPlayed(
															props.type,
															props.skipped,
															round,
														)
													: SkippedRounds.withSkipped(
															props.type,
															props.skipped,
															round,
														),
											)
										}
										data-testid={`round-played-${round}`}
									/>
									<label for={`${id}-${round}`} class="mb-0">
										{t(`forms:options.skippableRound.${round}`)}
									</label>
								</div>
								{skippedPrerequisite() ? (
									<div class={styles.lockedHint}>
										{t("forms:bottomTexts.roundNotPlayedWithout", {
											round: t(
												`forms:options.skippableRound.${skippedPrerequisite()!}`,
											),
										})}
									</div>
								) : null}
							</div>
						);
					}}
				</For>
			</FormFieldGroup>
		</FormFieldWrapper>
	);
}
