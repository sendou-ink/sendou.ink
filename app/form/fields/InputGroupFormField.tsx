import * as React from "react";
import { useTranslation } from "react-i18next";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import type { FormFieldItemsWithImage, FormFieldProps } from "../types";
import { ariaAttributes, labelId } from "../utils";
import { FormFieldGroup, FormFieldWrapper } from "./FormFieldWrapper";

type RadioGroupFormFieldProps<V extends string> = Omit<
	FormFieldProps<"radio-group">,
	"items"
> & {
	items: FormFieldItemsWithImage<V>;
	variant?: "chip";
	value: V;
	onChange: (value: V) => void;
	disabled?: boolean;
};

export function RadioGroupFormField<V extends string>({
	name,
	label,
	bottomText,
	items,
	error,
	onBlur,
	value,
	onChange,
	minLength,
	disabled,
	variant,
}: RadioGroupFormFieldProps<V>) {
	const id = React.useId();

	const itemsWithLabels = useItemsWithResolvedLabels(items);

	const required = typeof minLength !== "number" || minLength > 0;
	const fieldAria = ariaAttributes({ name, error, bottomText, required });
	// no aria-errormessage, submit focuses the element carrying it and the group isn't focusable
	const groupAria = {
		"aria-labelledby": label ? labelId(id) : undefined,
		"aria-describedby": fieldAria["aria-describedby"],
		"aria-invalid": fieldAria["aria-invalid"],
		"aria-required": fieldAria["aria-required"],
	};

	return (
		<FormFieldWrapper
			id={id}
			isGroup
			name={name}
			label={label}
			required={required}
			error={error}
			bottomText={bottomText}
		>
			{variant === "chip" ? (
				<SendouChipRadioGroup {...groupAria}>
					{itemsWithLabels.map((item) => (
						<SendouChipRadio
							key={item.value}
							name={id}
							value={item.value}
							checked={value === item.value}
							onChange={(newValue) => onChange(newValue as V)}
						>
							{item.resolvedLabel}
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
			) : (
				<div
					role="radiogroup"
					aria-orientation="vertical"
					className="stack sm items-start"
					{...groupAria}
				>
					{itemsWithLabels.map((item) => (
						<div key={item.value} className="stack horizontal sm items-center">
							<input
								type="radio"
								id={`${id}-${item.value}`}
								name={id}
								value={item.value}
								checked={value === item.value}
								onChange={() => onChange(item.value)}
								onBlur={() => onBlur?.()}
								disabled={disabled}
							/>
							<label
								htmlFor={`${id}-${item.value}`}
								className="stack horizontal sm items-center mb-0 whitespace-nowrap"
							>
								{item.imgSrc ? (
									<img src={item.imgSrc} width={24} height={24} alt="" />
								) : null}
								{item.resolvedLabel}
							</label>
						</div>
					))}
				</div>
			)}
		</FormFieldWrapper>
	);
}

type CheckboxGroupFormFieldProps<V extends string> = Omit<
	FormFieldProps<"checkbox-group">,
	"items"
> & {
	items: FormFieldItemsWithImage<V>;
	value: V[];
	onChange: (value: V[]) => void;
	disabled?: boolean;
};

export function CheckboxGroupFormField<V extends string>({
	name,
	label,
	bottomText,
	items,
	error,
	onBlur,
	value,
	onChange,
	minLength,
	disabled,
}: CheckboxGroupFormFieldProps<V>) {
	const id = React.useId();

	const itemsWithLabels = useItemsWithResolvedLabels(items);

	const required = (minLength ?? 0) > 0;
	const { "aria-invalid": ariaInvalid } = ariaAttributes({
		name,
		error,
		bottomText,
	});

	const handleChange = (itemValue: V, checked: boolean) => {
		const newValue = checked
			? [...value, itemValue]
			: value.filter((v) => v !== itemValue);
		onChange(newValue);
		// the click event would otherwise validate the pre-click value and show a stale error
		onBlur?.(newValue);
	};

	return (
		<FormFieldWrapper
			id={id}
			name={name}
			label={label}
			required={required}
			error={error}
			bottomText={bottomText}
			isGroup
		>
			<FormFieldGroup
				labelledBy={label ? labelId(id) : undefined}
				name={name}
				error={error}
				bottomText={bottomText}
				className="stack sm items-start"
			>
				{itemsWithLabels.map((item) => (
					<div key={item.value} className="stack horizontal sm items-center">
						<input
							type="checkbox"
							id={`${id}-${item.value}`}
							value={item.value}
							checked={value.includes(item.value)}
							onChange={(e) => handleChange(item.value, e.target.checked)}
							disabled={disabled || item.disabled}
							aria-invalid={ariaInvalid}
						/>
						<label
							htmlFor={`${id}-${item.value}`}
							className="stack horizontal sm items-center mb-0 whitespace-nowrap"
						>
							{item.imgSrc ? (
								<img src={item.imgSrc} width={24} height={24} alt="" />
							) : null}
							{item.resolvedLabel}
						</label>
					</div>
				))}
			</FormFieldGroup>
		</FormFieldWrapper>
	);
}

function useItemsWithResolvedLabels<V extends string>(
	items: FormFieldItemsWithImage<V>,
) {
	const { t, i18n } = useTranslation();

	return items.map((item) => {
		const itemLabel = item.label;
		const resolvedLabel =
			typeof itemLabel === "function"
				? itemLabel(i18n.language)
				: typeof itemLabel === "string" && itemLabel.includes(":")
					? t(itemLabel as never)
					: String(itemLabel);

		return {
			...item,
			resolvedLabel,
		};
	});
}
