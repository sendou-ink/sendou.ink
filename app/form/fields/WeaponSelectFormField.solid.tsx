// twin-of: WeaponSelectFormField.tsx@49f8d5826d0d
import { WeaponSelect } from "~/components/WeaponSelect";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldMessages, useTranslatedTexts } from "./FormFieldWrapper";
import styles from "./WeaponSelectFormField.module.css";

type WeaponSelectFormFieldProps = FormFieldProps<"weapon-select"> & {
	value: MainWeaponId | null;
	onChange: (value: MainWeaponId | null) => void;
	disabled?: boolean;
};

export function WeaponSelectFormField(props: WeaponSelectFormFieldProps) {
	const { translatedLabel } = useTranslatedTexts({ label: () => props.label });
	const aria = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		});

	return (
		<div class={styles.root}>
			<WeaponSelect
				label={translatedLabel()}
				value={props.value}
				onChange={(id) => {
					props.onChange(id);
					props.onBlur?.(id);
				}}
				isRequired={props.required}
				clearable={!props.required}
				isDisabled={props.disabled}
				aria-invalid={aria()["aria-invalid"]}
				aria-describedby={aria()["aria-describedby"]}
				aria-errormessage={aria()["aria-errormessage"]}
			/>
			<FormFieldMessages
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			/>
		</div>
	);
}
