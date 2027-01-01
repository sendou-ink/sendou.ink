import type { JSX } from "@solidjs/web";
import { createMemo, omit } from "solid-js";
import { createControlledValue } from "./controlled-value";

interface DateInputProps<T>
	extends Pick<
		JSX.InputHTMLAttributes<HTMLInputElement>,
		| "id"
		| "disabled"
		| "aria-label"
		| "aria-invalid"
		| "aria-describedby"
		| "aria-errormessage"
		| "aria-required"
	> {
	value: T | null;
	/** `isBadInput` = the input holds a partial or impossible date, e.g. 31.9. */
	onChange: (value: T | null, meta: { isBadInput: boolean }) => void;
	onBlur?: () => void;
}

/**
 * Native `date` input, so the browser owns locale and the picker UI. Renders only the input: wrap it in
 * `DatetimeFormField` for a label and messages, or pair it with a `<Label>`.
 */
export function SendouDatePicker(props: DateInputProps<Temporal.PlainDate>) {
	return (
		<DateInput
			{...props}
			type="date"
			toInputValue={(date) => date.toString()}
			fromInputValue={(inputValue) => Temporal.PlainDate.from(inputValue)}
		/>
	);
}

/** `SendouDatePicker` with the time of day: a native `datetime-local` input. */
export function SendouDateTimePicker(
	props: DateInputProps<Temporal.PlainDateTime>,
) {
	return (
		<DateInput
			{...props}
			type="datetime-local"
			toInputValue={(dateTime) => dateTime.toString({ smallestUnit: "minute" })}
			fromInputValue={(inputValue) => Temporal.PlainDateTime.from(inputValue)}
		/>
	);
}

function DateInput<T>(
	props: DateInputProps<T> & {
		type: "date" | "datetime-local";
		toInputValue: (value: T) => string;
		fromInputValue: (inputValue: string) => T;
	},
) {
	const inputProps = omit(
		props,
		"type",
		"value",
		"onChange",
		"onBlur",
		"toInputValue",
		"fromInputValue",
	);

	const inputValue = createMemo(() =>
		props.value ? props.toInputValue(props.value) : "",
	);
	const controlled = createControlledValue(inputValue);

	const parse = (raw: string) => {
		if (!raw) return null;

		try {
			return props.fromInputValue(raw);
		} catch {
			// a year of five digits or more, which the input allows while typing
			return null;
		}
	};

	return (
		<input
			{...inputProps}
			ref={controlled.ref}
			class="w-full"
			type={props.type}
			defaultValue={inputValue()}
			onInput={(event) => {
				const input = event.currentTarget;
				if (!controlled.hasChanged(input)) return;

				const value = parse(input.value);
				props.onChange(value, {
					isBadInput: input.validity.badInput || (!value && input.value !== ""),
				});
			}}
			onBlur={() => props.onBlur?.()}
		/>
	);
}
