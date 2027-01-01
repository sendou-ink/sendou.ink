import { createMemo, createSignal, createUniqueId } from "solid-js";
import {
	SendouDatePicker,
	SendouDateTimePicker,
} from "~/components/elements/DatePicker";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldWrapper } from "./FormFieldWrapper";

type DatetimeFormFieldProps = Omit<FormFieldProps<"datetime">, "onBlur"> & {
	onBlur?: () => void;
	disabled?: boolean;
} & (
		| {
				granularity?: "minute";
				value: Temporal.PlainDateTime | undefined;
				onChange: (value: Temporal.PlainDateTime | undefined) => void;
		  }
		| {
				granularity: "day";
				value: Temporal.PlainDate | undefined;
				onChange: (value: Temporal.PlainDate | undefined) => void;
		  }
	);

export function DatetimeFormField(props: DatetimeFormFieldProps) {
	const id = createUniqueId();
	const [hasBadInput, setHasBadInput] = createSignal(false);
	const displayedError = () =>
		props.error && hasBadInput() ? "forms:errors.invalidDate" : props.error;

	const aria = createMemo(() =>
		ariaAttributes({
			name: props.name,
			bottomText: props.bottomText,
			error: displayedError(),
			required: props.required,
		}),
	);

	const inputProps = {
		id,
		get disabled() {
			return props.disabled;
		},
		onBlur: () => props.onBlur?.(),
		get "aria-invalid"() {
			return aria()["aria-invalid"];
		},
		get "aria-describedby"() {
			return aria()["aria-describedby"];
		},
		get "aria-errormessage"() {
			return aria()["aria-errormessage"];
		},
		get "aria-required"() {
			return aria()["aria-required"];
		},
	};

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={props.label}
			required={props.required}
			error={displayedError()}
			bottomText={props.bottomText}
		>
			{props.granularity === "day" ? (
				<SendouDatePicker
					{...inputProps}
					value={props.value ?? null}
					onChange={(date, { isBadInput }) => {
						setHasBadInput(isBadInput);
						props.onChange(date ?? undefined);
					}}
				/>
			) : (
				<SendouDateTimePicker
					{...inputProps}
					value={props.value ?? null}
					onChange={(dateTime, { isBadInput }) => {
						setHasBadInput(isBadInput);
						props.onChange(dateTime ?? undefined);
					}}
				/>
			)}
		</FormFieldWrapper>
	);
}
