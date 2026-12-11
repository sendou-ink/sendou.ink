// twin-of: InputGroupFormField.tsx@ed20617f71e3
import { createUniqueId, For } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { initialCheckedAttribute } from "~/glue/form-controls";
import { useTranslation } from "~/modules/i18n/useTranslation";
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

export function RadioGroupFormField<V extends string>(
	props: RadioGroupFormFieldProps<V>,
) {
	const id = createUniqueId();

	const itemsWithLabels = useItemsWithResolvedLabels(() => props.items);

	const required = () =>
		typeof props.minLength !== "number" || props.minLength > 0;
	const fieldAria = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
			required: required(),
		});

	return (
		<FormFieldWrapper
			id={id}
			isGroup
			name={props.name}
			label={props.label}
			required={required()}
			error={props.error}
			bottomText={props.bottomText}
		>
			{/* no aria-errormessage, submit focuses the element carrying it and the group isn't focusable */}
			{props.variant === "chip" ? (
				<SendouChipRadioGroup
					aria-labelledby={props.label ? labelId(id) : undefined}
					aria-describedby={fieldAria()["aria-describedby"]}
					aria-invalid={fieldAria()["aria-invalid"]}
					aria-required={fieldAria()["aria-required"]}
				>
					<For each={itemsWithLabels()} keyed={(item) => item.value}>
						{(item) => (
							<SendouChipRadio
								name={id}
								value={item().value}
								checked={props.value === item().value}
								onChange={(newValue) => props.onChange(newValue as V)}
							>
								{item().resolvedLabel}
							</SendouChipRadio>
						)}
					</For>
				</SendouChipRadioGroup>
			) : (
				<div
					role="radiogroup"
					aria-orientation="vertical"
					class="stack sm items-start"
					aria-labelledby={props.label ? labelId(id) : undefined}
					aria-describedby={fieldAria()["aria-describedby"]}
					aria-invalid={fieldAria()["aria-invalid"]}
					aria-required={fieldAria()["aria-required"]}
				>
					<For each={itemsWithLabels()} keyed={(item) => item.value}>
						{(item) => (
							<div class="stack horizontal sm items-center">
								<input
									type="radio"
									id={`${id}-${item().value}`}
									name={id}
									value={item().value}
									checked={props.value === item().value}
									ref={initialCheckedAttribute(
										() => props.value === item().value,
									)}
									onChange={() => props.onChange(item().value)}
									onBlur={() => props.onBlur?.()}
									disabled={props.disabled}
								/>
								<label
									for={`${id}-${item().value}`}
									class="stack horizontal sm items-center mb-0 whitespace-nowrap"
								>
									{item().imgSrc ? (
										<img src={item().imgSrc} width={24} height={24} alt="" />
									) : null}
									{item().resolvedLabel}
								</label>
							</div>
						)}
					</For>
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

export function CheckboxGroupFormField<V extends string>(
	props: CheckboxGroupFormFieldProps<V>,
) {
	const id = createUniqueId();

	const itemsWithLabels = useItemsWithResolvedLabels(() => props.items);

	const required = () => (props.minLength ?? 0) > 0;
	const ariaInvalid = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		})["aria-invalid"];

	const handleChange = (itemValue: V, checked: boolean) => {
		const newValue = checked
			? [...props.value, itemValue]
			: props.value.filter((v) => v !== itemValue);
		props.onChange(newValue);
		// the click event would otherwise validate the pre-click value and show a stale error
		props.onBlur?.(newValue);
	};

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={props.label}
			required={required()}
			error={props.error}
			bottomText={props.bottomText}
			isGroup
		>
			<FormFieldGroup
				labelledBy={props.label ? labelId(id) : undefined}
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
				class="stack sm items-start"
			>
				<For each={itemsWithLabels()} keyed={(item) => item.value}>
					{(item) => (
						<div class="stack horizontal sm items-center">
							<input
								type="checkbox"
								id={`${id}-${item().value}`}
								value={item().value}
								checked={props.value.includes(item().value)}
								ref={initialCheckedAttribute(() =>
									props.value.includes(item().value),
								)}
								onChange={(e) =>
									handleChange(item().value, e.currentTarget.checked)
								}
								disabled={props.disabled}
								aria-invalid={ariaInvalid()}
							/>
							<label
								for={`${id}-${item().value}`}
								class="stack horizontal sm items-center mb-0 whitespace-nowrap"
							>
								{item().imgSrc ? (
									<img src={item().imgSrc} width={24} height={24} alt="" />
								) : null}
								{item().resolvedLabel}
							</label>
						</div>
					)}
				</For>
			</FormFieldGroup>
		</FormFieldWrapper>
	);
}

function useItemsWithResolvedLabels<V extends string>(
	items: () => FormFieldItemsWithImage<V>,
) {
	const { t, i18n } = useTranslation();

	return () =>
		items().map((item) => {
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
