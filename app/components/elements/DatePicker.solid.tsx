// twin-of: DatePicker.tsx@b4e2182c0112
import { tz } from "@date-fns/tz";
import type { JSX } from "@solidjs/web";
import { isServer } from "@solidjs/web";
import { format, isValid, parse } from "date-fns";
import { type Accessor, createEffect, createMemo, omit } from "solid-js";

const DATE_INPUT_FORMAT = "yyyy-MM-dd";
const DATETIME_INPUT_FORMAT = "yyyy-MM-dd'T'HH:mm";

interface SendouDatePickerProps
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
	value: Date | null;
	/** `isBadInput` = the input holds a partial or impossible date, e.g. 31.9. */
	onChange: (value: Date | null, meta: { isBadInput: boolean }) => void;
	granularity?: "day" | "minute";
	onBlur?: () => void;
	/** Zone the value is read and written in, default the browser's own. */
	timeZone?: string;
}

/**
 * Native `date` / `datetime-local` input, so the browser owns locale, clock format and the picker UI.
 * Renders only the input: wrap it in `DatetimeFormField` for a label and messages, or pair it with a `<Label>`.
 */
export function SendouDatePicker(props: SendouDatePickerProps) {
	const inputProps = omit(
		props,
		"value",
		"onChange",
		"granularity",
		"onBlur",
		"timeZone",
	);
	const granularity = () => props.granularity ?? "minute";

	const inputValue = createMemo(() =>
		props.value
			? format(
					props.value,
					granularity() === "day" ? DATE_INPUT_FORMAT : DATETIME_INPUT_FORMAT,
					{ in: props.timeZone ? tz(props.timeZone) : undefined },
				)
			: "",
	);
	const controlled = createControlledValue(inputValue);

	return (
		<input
			{...inputProps}
			ref={controlled.ref}
			class="w-full"
			type={granularity() === "day" ? "date" : "datetime-local"}
			value={isServer ? inputValue() : undefined}
			onInput={(event) => {
				const input = event.currentTarget;
				if (!controlled.hasChanged(input)) return;

				props.onChange(
					parseInputValue(input.value, granularity(), props.timeZone),
					{ isBadInput: input.validity.badInput },
				);
			}}
			onBlur={() => props.onBlur?.()}
		/>
	);
}

// the input's value is local time without a zone, which `new Date(string)`
// would misread as UTC for date-only values, so it is parsed against the
// format it was written with
function parseInputValue(
	raw: string,
	granularity: "day" | "minute",
	timeZone: string | undefined,
): Date | null {
	if (!raw) return null;

	const date = parse(
		raw,
		granularity === "day" ? DATE_INPUT_FORMAT : DATETIME_INPUT_FORMAT,
		new Date(),
		{ in: timeZone ? tz(timeZone) : undefined },
	);

	return isValid(date) ? new Date(date.getTime()) : null;
}

/**
 * A controlled input the way React does it: the value is written only when it differs from the input's own and
 * only real value changes are reported, so a partially typed date (value "") is neither cleared nor re-reported.
 */
function createControlledValue(value: Accessor<string>) {
	let input: HTMLInputElement | undefined;
	let trackedValue = "";

	createEffect(value, (next) => {
		if (!input) return;
		if (input.value !== next) input.value = next;
		trackedValue = input.value;
	});

	return {
		ref: (element: HTMLInputElement) => {
			input = element;
		},
		hasChanged: (element: HTMLInputElement) => {
			if (element.value === trackedValue) return false;
			trackedValue = element.value;
			return true;
		},
	};
}
