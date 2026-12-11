// twin-of: SwitchFormField.tsx@574d42a8a243
import type { JSX } from "@solidjs/web";
import { createUniqueId } from "solid-js";
import { SendouSwitch } from "~/components/elements/Switch";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldMessages, useTranslatedTexts } from "./FormFieldWrapper";

type SwitchFormFieldProps = Omit<FormFieldProps<"switch">, "onBlur"> & {
	checked: boolean;
	onChange: (checked: boolean) => void;
	isDisabled?: boolean;
	labelPopover?: JSX.Element;
};

export function SwitchFormField(props: SwitchFormFieldProps) {
	const id = createUniqueId();
	const { translatedLabel } = useTranslatedTexts({ label: () => props.label });

	const aria = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		});

	return (
		<div class="stack xs">
			<div class="stack horizontal sm items-center">
				<SendouSwitch
					id={id}
					isSelected={props.checked}
					onChange={(checked) => props.onChange(checked)}
					isDisabled={props.isDisabled}
					aria-invalid={aria()["aria-invalid"]}
					aria-describedby={aria()["aria-describedby"]}
					aria-errormessage={aria()["aria-errormessage"]}
				>
					{translatedLabel()}
				</SendouSwitch>
				{props.labelPopover}
			</div>
			<FormFieldMessages
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			/>
		</div>
	);
}
