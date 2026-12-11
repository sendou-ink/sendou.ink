// twin-of: DatetimeFormField.tsx@60b62bb4ce87
import { createMemo, createSignal, createUniqueId } from "solid-js";
import { SendouDatePicker } from "~/components/elements/DatePicker";
import { useFormWallClockZone } from "../SendouForm";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldWrapper } from "./FormFieldWrapper";

type DatetimeFormFieldProps = Omit<
	FormFieldProps<"datetime">,
	"min" | "max" | "onBlur"
> & {
	value: Date | undefined;
	onChange: (value: Date | undefined) => void;
	onBlur?: () => void;
	granularity?: "day" | "minute";
	disabled?: boolean;
};

export function DatetimeFormField(props: DatetimeFormFieldProps) {
	const id = createUniqueId();
	const wallClockZone = useFormWallClockZone();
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

	const handleChange = (
		val: Date | null,
		{ isBadInput }: { isBadInput: boolean },
	) => {
		setHasBadInput(isBadInput);
		props.onChange(val ?? undefined);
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
			<SendouDatePicker
				id={id}
				granularity={props.granularity ?? "minute"}
				disabled={props.disabled}
				value={props.value ?? null}
				onChange={handleChange}
				timeZone={wallClockZone()}
				onBlur={() => props.onBlur?.()}
				aria-invalid={aria()["aria-invalid"]}
				aria-describedby={aria()["aria-describedby"]}
				aria-errormessage={aria()["aria-errormessage"]}
				aria-required={aria()["aria-required"]}
			/>
		</FormFieldWrapper>
	);
}
