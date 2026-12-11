// twin-of: FieldsetFormField.tsx@2f4387401cf7
import { createUniqueId, For } from "solid-js";
import type * as v from "valibot";
import { FormMessage } from "~/components/FormMessage";
import { FormField } from "../FormField";
import type { FormFieldProps } from "../types";
import { errorMessageId, infoMessageId } from "../utils";
import { FormFieldGroup, useTranslatedTexts } from "./FormFieldWrapper";

type FieldsetFormFieldProps<S extends v.ObjectEntries> = Omit<
	FormFieldProps<"fieldset">,
	"fields"
> & {
	name: string;
	fields: v.ObjectSchema<S, undefined>;
	disabled?: boolean;
};

export function FieldsetFormField<S extends v.ObjectEntries>(
	props: FieldsetFormFieldProps<S>,
) {
	const labelId = createUniqueId();
	const fieldNames = () => Object.keys(props.fields.entries);
	const { translatedLabel, translatedBottomText, translatedError } =
		useTranslatedTexts({
			label: () => props.label,
			bottomText: () => props.bottomText,
			error: () => props.error,
		});

	return (
		<FormFieldGroup
			labelledBy={translatedLabel() ? labelId : undefined}
			name={props.name}
			error={translatedError()}
			bottomText={translatedError() ? undefined : translatedBottomText()}
			class="stack md"
		>
			{translatedLabel() ? (
				<div id={labelId} class="text-xs font-semi-bold">
					{translatedLabel()}
				</div>
			) : null}
			<For each={fieldNames()}>
				{(fieldName) => (
					<FormField
						name={`${props.name}.${fieldName}`}
						field={props.fields.entries[fieldName]}
						disabled={props.disabled}
					/>
				)}
			</For>
			{translatedError() ? (
				<FormMessage type="error" id={errorMessageId(props.name)}>
					{translatedError()}
				</FormMessage>
			) : null}
			{translatedBottomText() && !translatedError() ? (
				<FormMessage type="info" id={infoMessageId(props.name)}>
					{translatedBottomText()}
				</FormMessage>
			) : null}
		</FormFieldGroup>
	);
}
