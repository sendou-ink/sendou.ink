// twin-of: InGameNameFormField.tsx@5ae298e6e161
import { createUniqueId } from "solid-js";
import { IngameNameInput } from "~/components/IngameNameInput";
import { inGameNameLength } from "~/features/user-page/in-game-name";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldWrapper } from "./FormFieldWrapper";

type InGameNameFormFieldProps = FormFieldProps<"in-game-name"> & {
	disabled?: boolean;
	value: string;
	onChange: (value: string) => void;
};

export function InGameNameFormField(props: InGameNameFormFieldProps) {
	const id = createUniqueId();

	const aria = () =>
		ariaAttributes({
			name: props.name,
			bottomText: props.bottomText,
			error: props.error,
			required: props.required,
		});

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={props.label}
			required={props.required}
			error={props.error}
			bottomText={props.bottomText}
			valueLimits={{
				current: inGameNameLength(props.value),
				max: props.maxLength,
			}}
		>
			<IngameNameInput
				id={id}
				name={props.name}
				value={props.value}
				onChange={props.onChange}
				onBlur={() => props.onBlur?.()}
				disabled={props.disabled}
				aria-invalid={aria()["aria-invalid"]}
				aria-describedby={aria()["aria-describedby"]}
				aria-errormessage={aria()["aria-errormessage"]}
				aria-required={aria()["aria-required"]}
			/>
		</FormFieldWrapper>
	);
}
