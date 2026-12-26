import { createUniqueId, onSettled } from "solid-js";
import { whenAttached } from "~/utils/when-attached";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldWrapper } from "./FormFieldWrapper";

type TextareaFormFieldProps = FormFieldProps<"text-area"> & {
	disabled?: boolean;
	autoFocus?: boolean;
	value: string;
	onChange: (value: string) => void;
};

export function TextareaFormField(props: TextareaFormFieldProps) {
	const id = createUniqueId();
	let textarea!: HTMLTextAreaElement;

	// the attribute only focuses on the server render, and once per document
	onSettled(() => {
		if (!props.autoFocus) return;

		return whenAttached(
			() => textarea,
			() => {
				if (document.activeElement !== textarea) textarea.focus();
				moveCaretToEnd(textarea);
			},
		);
	});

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
			valueLimits={
				props.maxLength
					? { current: props.value?.length ?? 0, max: props.maxLength }
					: undefined
			}
		>
			<textarea
				id={id}
				ref={textarea}
				value={props.value ?? ""}
				onInput={(e) => props.onChange(e.currentTarget.value)}
				onBlur={() => props.onBlur?.()}
				disabled={props.disabled}
				autocomplete="off"
				// biome-ignore lint/a11y/noAutofocus: opt-in per call site, used for inline edit forms
				autofocus={props.autoFocus}
				aria-invalid={aria()["aria-invalid"]}
				aria-describedby={aria()["aria-describedby"]}
				aria-errormessage={aria()["aria-errormessage"]}
				aria-required={aria()["aria-required"]}
			/>
		</FormFieldWrapper>
	);
}

/** Autofocus leaves the caret before existing text. */
function moveCaretToEnd(element: HTMLTextAreaElement) {
	element.setSelectionRange(element.value.length, element.value.length);
}
