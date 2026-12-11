// twin-of: BadgesFormField.tsx@8923cb56916d
import { createUniqueId } from "solid-js";
import { BadgesSelector } from "~/features/badges/components/BadgesSelector";
import type { BadgeOption, FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldWrapper } from "./FormFieldWrapper";

type BadgesFormFieldProps = Omit<FormFieldProps<"badges">, "onBlur"> & {
	value: number[];
	onChange: (value: number[]) => void;
	onBlur?: () => void;
	options: BadgeOption[];
	disabled?: boolean;
};

export function BadgesFormField(props: BadgesFormFieldProps) {
	const id = createUniqueId();

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={props.label}
			error={props.error}
			bottomText={props.bottomText}
		>
			<BadgesSelector
				id={id}
				{...ariaAttributes({
					name: props.name,
					error: props.error,
					bottomText: props.bottomText,
				})}
				options={props.options}
				selectedBadges={props.value}
				onChange={props.onChange}
				onBlur={props.onBlur}
				maxCount={props.maxCount}
				disabled={props.disabled}
			/>
		</FormFieldWrapper>
	);
}
