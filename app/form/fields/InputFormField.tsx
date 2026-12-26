import type { JSX } from "@solidjs/web";
import { createUniqueId, onSettled } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { whenAttached } from "~/utils/when-attached";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldWrapper } from "./FormFieldWrapper";

type InputFormFieldProps = FormFieldProps<"text-field"> & {
	disabled?: boolean;
	autoFocus?: boolean;
	labelPopover?: JSX.Element;
	value: string;
	onChange: (value: string) => void;
	/** Overrides the error and help text wiring derived from `name`, e.g. to also point at messages of a parent field. */
	aria?: ReturnType<typeof ariaAttributes>;
};

export function InputFormField(props: InputFormFieldProps) {
	const id = createUniqueId();
	const { t } = useTranslation(["forms"]);
	let input!: HTMLInputElement;

	// the attribute only focuses on the server render, and once per document
	onSettled(() => {
		if (!props.autoFocus) return;

		return whenAttached(
			() => input,
			() => {
				if (document.activeElement !== input) input.focus();
			},
		);
	});

	const translatedPlaceholder = () =>
		props.placeholder?.includes(":")
			? t(props.placeholder as never)
			: props.placeholder;

	const aria = () =>
		props.aria ??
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
			labelPopover={props.labelPopover}
			required={props.required}
			error={props.error}
			bottomText={props.bottomText}
		>
			<div class={props.leftAddon ? "input-container" : undefined}>
				{props.leftAddon ? (
					<span class="input-addon">{props.leftAddon}</span>
				) : null}
				<input
					ref={input}
					id={id}
					class={props.leftAddon ? "in-container" : undefined}
					type={props.inputType ?? "text"}
					inputmode={props.inputMode}
					autocapitalize={props.inputMode ? "off" : undefined}
					spellcheck={props.inputMode ? "false" : undefined}
					value={props.value}
					onInput={(e) => {
						const typed = e.currentTarget.value;
						const next = props.transformValue
							? props.transformValue(typed)
							: typed;
						// a rejected or transformed keystroke is not reverted by an unchanged value
						if (next !== typed) e.currentTarget.value = next;
						props.onChange(next);
					}}
					onBlur={() => props.onBlur?.()}
					maxlength={props.maxLength}
					disabled={props.disabled}
					autocomplete="off"
					// biome-ignore lint/a11y/noAutofocus: opt-in per call site, used for inline edit forms
					autofocus={props.autoFocus}
					placeholder={translatedPlaceholder()}
					aria-invalid={aria()["aria-invalid"]}
					aria-describedby={aria()["aria-describedby"]}
					aria-errormessage={aria()["aria-errormessage"]}
					aria-required={aria()["aria-required"]}
				/>
			</div>
		</FormFieldWrapper>
	);
}
