// twin-of: ClipCriteriaFields.tsx@977d5d559eb5
/** The clip criteria's chip rows (min splats, then a length cap per splat count), shared by the montage and a scanned VoD. */
import { For } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import {
	CLIP_CRITERIA_KILL_COUNTS,
	CLIP_CRITERIA_MAX_SECONDS_OPTIONS,
	type ClipCriteria,
	maxSecondsFor,
} from "../core/clips/criteria";
import styles from "./ClipCriteriaFields.module.css";

export function ClipCriteriaFields(props: {
	/** keeps the radio groups' names apart from other pickers on the page */
	idPrefix: string;
	criteria: ClipCriteria;
	onChange: (patch: Partial<ClipCriteria>) => void;
}) {
	return (
		<>
			<span class={styles.criterion}>
				<span class={styles.criterionLabel}>Min splats</span>
				<SendouChipRadioGroup>
					{CLIP_CRITERIA_KILL_COUNTS.map((kills) => (
						<SendouChipRadio
							name={`${props.idPrefix}-min-kills`}
							value={String(kills)}
							checked={props.criteria.minKills === kills}
							onChange={() => props.onChange({ minKills: kills })}
						>
							{kills}
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
			</span>
			<For
				each={CLIP_CRITERIA_KILL_COUNTS.filter(
					(kills) => kills >= props.criteria.minKills,
				)}
			>
				{(kills) => (
					<span class={styles.criterion}>
						<span class={styles.criterionLabel}>
							{kills === CLIP_CRITERIA_KILL_COUNTS.at(-1) ? `${kills}+` : kills}{" "}
							splats, max
						</span>
						<SendouChipRadioGroup>
							{CLIP_CRITERIA_MAX_SECONDS_OPTIONS.map((seconds) => (
								<SendouChipRadio
									name={`${props.idPrefix}-max-seconds-${kills}`}
									value={String(seconds)}
									checked={maxSecondsFor(props.criteria, kills) === seconds}
									onChange={() =>
										props.onChange({
											maxSecondsByKills: {
												...props.criteria.maxSecondsByKills,
												[kills]: seconds,
											},
										})
									}
								>
									{seconds}s
								</SendouChipRadio>
							))}
						</SendouChipRadioGroup>
					</span>
				)}
			</For>
		</>
	);
}
