// twin-of: TrophiesFormField.tsx@84c82c36af17
import { createUniqueId } from "solid-js";
import { TrophiesSelector } from "~/features/trophies/components/TrophiesSelector";
import type { FormFieldProps, TrophyOption } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldWrapper } from "./FormFieldWrapper";

type TrophiesFormFieldProps = Omit<FormFieldProps<"trophies">, "onBlur"> & {
	value: number[];
	onChange: (value: number[]) => void;
	onBlur?: () => void;
	options: TrophyOption[];
};

export function TrophiesFormField(props: TrophiesFormFieldProps) {
	const id = createUniqueId();

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={props.label}
			error={props.error}
			bottomText={props.bottomText}
		>
			<TrophiesSelector
				id={id}
				{...ariaAttributes({
					name: props.name,
					error: props.error,
					bottomText: props.bottomText,
				})}
				options={props.options}
				selectedTrophies={props.value}
				onChange={props.onChange}
				onBlur={props.onBlur}
				maxCount={props.maxCount}
			/>
		</FormFieldWrapper>
	);
}
