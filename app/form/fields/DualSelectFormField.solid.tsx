// twin-of: DualSelectFormField.tsx@c96005b96a32
import type { FormFieldItems, FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldMessages } from "./FormFieldWrapper";
import { SelectFormField } from "./SelectFormField";

type DualSelectFormFieldProps<V extends string> = Omit<
	FormFieldProps<"dual-select">,
	"clearable"
> & {
	fields: [
		{ label?: string; items: FormFieldItems<V> },
		{ label?: string; items: FormFieldItems<V> },
	];
	value: [V | null, V | null];
	onChange: (value: [V | null, V | null]) => void;
	disabled?: boolean;
};

export function DualSelectFormField<V extends string>(
	props: DualSelectFormFieldProps<V>,
) {
	const aria = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		});

	return (
		<div class="stack xs">
			<div class="stack horizontal md">
				<SelectFormField
					label={props.fields[0].label}
					items={props.fields[0].items}
					value={props.value[0]}
					onChange={(newValue) => props.onChange([newValue, props.value[1]])}
					onBlur={props.onBlur}
					clearable
					disabled={props.disabled}
					aria={aria()}
				/>
				<SelectFormField
					label={props.fields[1].label}
					items={props.fields[1].items}
					value={props.value[1]}
					onChange={(newValue) => props.onChange([props.value[0], newValue])}
					onBlur={props.onBlur}
					clearable
					disabled={props.disabled}
					aria={aria()}
				/>
			</div>
			<FormFieldMessages
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			/>
		</div>
	);
}
