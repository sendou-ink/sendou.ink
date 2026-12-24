import { createUniqueId } from "solid-js";
import { createControlledValue } from "~/components/elements/controlled-value";
import type { FormFieldProps } from "../types";
import { ariaAttributes, labelId } from "../utils";
import {
	FormFieldGroup,
	FormFieldMessages,
	FormFieldWrapper,
	useTranslatedTexts,
} from "./FormFieldWrapper";

type TimeRange = { start: string; end: string } | null;

type TimeRangeFormFieldProps = Omit<FormFieldProps<"time-range">, "onBlur"> & {
	value: TimeRange;
	onChange: (value: TimeRange) => void;
	onBlur?: () => void;
	disabled?: boolean;
};

export function TimeRangeFormField(props: TimeRangeFormFieldProps) {
	const id = createUniqueId();
	const startId = createUniqueId();
	const endId = createUniqueId();
	const ariaInvalid = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		})["aria-invalid"];

	const { translatedLabel } = useTranslatedTexts({ label: () => props.label });
	const { translatedLabel: translatedStartLabel } = useTranslatedTexts({
		label: () => props.startLabel,
	});
	const { translatedLabel: translatedEndLabel } = useTranslatedTexts({
		label: () => props.endLabel,
	});

	const startValue = () => props.value?.start ?? "";
	const endValue = () => props.value?.end ?? "";
	const startControlled = createControlledValue(startValue);
	const endControlled = createControlledValue(endValue);

	const handleStartChange = (input: HTMLInputElement) => {
		if (!startControlled.hasChanged(input)) return;

		const newStart = input.value;
		if (!newStart && !props.value?.end) {
			props.onChange(null);
		} else {
			props.onChange({ start: newStart, end: props.value?.end ?? "" });
		}
	};

	const handleEndChange = (input: HTMLInputElement) => {
		if (!endControlled.hasChanged(input)) return;

		const newEnd = input.value;
		if (!newEnd && !props.value?.start) {
			props.onChange(null);
		} else {
			props.onChange({ start: props.value?.start ?? "", end: newEnd });
		}
	};

	return (
		<FormFieldGroup
			labelledBy={translatedLabel() ? labelId(id) : undefined}
			name={props.name}
			error={props.error}
			bottomText={props.bottomText}
			class="stack xs"
		>
			{translatedLabel() ? (
				<span id={labelId(id)} class="text-sm font-semi-bold">
					{translatedLabel()}
				</span>
			) : null}
			<div class="stack horizontal sm">
				<FormFieldWrapper id={startId} label={translatedStartLabel()}>
					<input
						ref={startControlled.ref}
						id={startId}
						type="time"
						defaultValue={startValue()}
						onInput={(e) => handleStartChange(e.currentTarget)}
						onBlur={() => props.onBlur?.()}
						disabled={props.disabled}
						aria-invalid={ariaInvalid()}
						class="size-extra-small"
					/>
				</FormFieldWrapper>
				<FormFieldWrapper id={endId} label={translatedEndLabel()}>
					<input
						ref={endControlled.ref}
						id={endId}
						type="time"
						defaultValue={endValue()}
						onInput={(e) => handleEndChange(e.currentTarget)}
						onBlur={() => props.onBlur?.()}
						disabled={props.disabled}
						aria-invalid={ariaInvalid()}
						class="size-extra-small"
					/>
				</FormFieldWrapper>
			</div>
			<FormFieldMessages
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			/>
		</FormFieldGroup>
	);
}
