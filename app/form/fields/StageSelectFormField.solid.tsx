// twin-of: StageSelectFormField.tsx@c24c6b324671
import { StageSelect } from "~/components/StageSelect";
import type { StageId } from "~/modules/in-game-lists/types";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldMessages, useTranslatedTexts } from "./FormFieldWrapper";
import styles from "./StageSelectFormField.module.css";

type StageSelectFormFieldProps = FormFieldProps<"stage-select"> & {
	value: StageId | null;
	onChange: (value: StageId) => void;
	disabled?: boolean;
};

export function StageSelectFormField(props: StageSelectFormFieldProps) {
	const { translatedLabel } = useTranslatedTexts({ label: () => props.label });
	const aria = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		});

	return (
		<div class={styles.root}>
			<StageSelect
				label={translatedLabel()}
				value={props.value}
				onChange={(id) => {
					props.onChange(id);
					props.onBlur?.(id);
				}}
				isRequired={props.required}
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
