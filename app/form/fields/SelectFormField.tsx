import { createMemo, createSignal, createUniqueId, For } from "solid-js";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { FormFieldItems, FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import {
	FormFieldMessages,
	FormFieldWrapper,
	useTranslatedTexts,
} from "./FormFieldWrapper";
import styles from "./SelectFormField.module.css";

type SelectFormFieldProps<V extends string> = Omit<
	FormFieldProps<"select">,
	"items" | "clearable" | "onBlur" | "name" | "searchable"
> & {
	name?: string;
	items: FormFieldItems<V>;
	value: V | null;
	onChange: (value: V | null) => void;
	onSelect?: (value: V) => void;
	onBlur?: () => void;
	clearable?: boolean;
	searchable?: boolean;
	disabled?: boolean;
	/** Overrides the error and help text wiring derived from `name`, e.g. for a select whose messages its parent field renders. */
	aria?: ReturnType<typeof ariaAttributes>;
};

interface ResolvedItem<V extends string> {
	value: V;
	resolvedLabel: string;
	description?: FormFieldItems<V>[number]["description"];
	group?: string;
}

export function SelectFormField<V extends string>(
	props: SelectFormFieldProps<V>,
) {
	const { t, i18n } = useTranslation(["common"]);
	const id = createUniqueId();
	const fieldAria = () =>
		props.aria ??
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		});

	const resolveLabel = (itemLabel: FormFieldItems<V>[number]["label"]) =>
		typeof itemLabel === "function"
			? itemLabel(i18n.language)
			: typeof itemLabel === "string" &&
					itemLabel.includes(":") &&
					i18n.exists(itemLabel)
				? t(itemLabel as never)
				: String(itemLabel);

	const itemsWithResolvedLabels = createMemo(() =>
		props.items.map(
			(item): ResolvedItem<V> => ({
				value: item.value,
				resolvedLabel: resolveLabel(item.label),
				description: item.description,
				group: item.group ? resolveLabel(item.group) : undefined,
			}),
		),
	);

	const isCustomSelect = () =>
		props.searchable ||
		itemsWithResolvedLabels().some((item) => item.description);

	const selectedValue = () => props.value ?? "";

	const handleChange = (e: Event & { currentTarget: HTMLSelectElement }) => {
		const newValue =
			e.currentTarget.value === "" ? null : (e.currentTarget.value as V);
		props.onChange(newValue);
		if (newValue && props.onSelect) {
			props.onSelect(newValue);
		}
	};

	return (
		<>
			{isCustomSelect() ? (
				<CustomSelect
					name={props.name}
					label={props.label}
					bottomText={props.bottomText}
					error={props.error}
					items={itemsWithResolvedLabels()}
					value={props.value}
					onChange={props.onChange}
					onBlur={props.onBlur}
					clearable={props.clearable}
					disabled={props.disabled}
					searchPlaceholder={
						props.searchable ? t("common:actions.search") : undefined
					}
					aria={fieldAria()}
				/>
			) : (
				<FormFieldWrapper
					id={id}
					name={props.name}
					label={props.label}
					error={props.error}
					bottomText={props.bottomText}
				>
					<select
						id={id}
						name={props.name}
						onChange={handleChange}
						onBlur={() => props.onBlur?.()}
						disabled={props.disabled}
						aria-invalid={fieldAria()["aria-invalid"]}
						aria-describedby={fieldAria()["aria-describedby"]}
						aria-errormessage={fieldAria()["aria-errormessage"]}
						aria-required={fieldAria()["aria-required"]}
					>
						{props.clearable ? (
							<option value="" selected={selectedValue() === ""}>
								—
							</option>
						) : null}
						<For
							each={groupConsecutive(itemsWithResolvedLabels())}
							keyed={false}
						>
							{(groupOfItems) => (
								<>
									{groupOfItems().group ? (
										<optgroup label={groupOfItems().group}>
											<legend class={styles.groupLabel}>
												{groupOfItems().group}
											</legend>
											<SelectOptions
												items={groupOfItems().items}
												selectedValue={selectedValue()}
											/>
										</optgroup>
									) : (
										<SelectOptions
											items={groupOfItems().items}
											selectedValue={selectedValue()}
										/>
									)}
								</>
							)}
						</For>
					</select>
				</FormFieldWrapper>
			)}
		</>
	);
}

function SelectOptions<V extends string>(props: {
	items: Array<ResolvedItem<V>>;
	selectedValue: string;
}) {
	return (
		<For each={props.items} keyed={(item) => item.value}>
			{(item) => (
				<option
					value={item().value}
					selected={item().value === props.selectedValue}
				>
					{item().resolvedLabel}
				</option>
			)}
		</For>
	);
}

function CustomSelect<V extends string>(props: {
	name?: string;
	label?: string;
	bottomText?: string;
	error?: string;
	items: Array<ResolvedItem<V>>;
	value: V | null;
	onChange: (value: V | null) => void;
	onBlur?: () => void;
	clearable?: boolean;
	disabled?: boolean;
	searchPlaceholder?: string;
	aria: ReturnType<typeof ariaAttributes>;
}) {
	const { translatedLabel } = useTranslatedTexts({ label: () => props.label });
	const [hasOpened, setHasOpened] = createSignal(false);

	// the Autocomplete wrapper of searchable selects drops falsy keys, so only
	// plain selects render the clear choice as a list item like the native
	// select's "—" option; searchable ones keep the clear button
	const hasEmptyItem = () =>
		Boolean(props.clearable && !props.searchPlaceholder);

	const selectedKey = () => props.value ?? (hasEmptyItem() ? "" : null);

	const allSelectItems = createMemo(() => [
		...(hasEmptyItem()
			? [{ id: "", textValue: "—", description: undefined }]
			: []),
		...props.items.map((item) => ({
			id: item.value as string,
			textValue: item.resolvedLabel,
			description: item.description,
		})),
	]);

	// a closed select shows only the selected option, so the rest are created when it first opens
	const selectItems = createMemo(() =>
		hasOpened()
			? allSelectItems()
			: allSelectItems().filter((item) => item.id === selectedKey()),
	);

	return (
		<div class={styles.searchable}>
			<SendouSelect
				label={translatedLabel()}
				selectedKey={selectedKey()}
				onSelectionChange={(key) => {
					const newValue = key === "" ? null : (key as V);
					props.onChange(newValue);
					props.onBlur?.();
				}}
				onOpenChange={(isOpen) => {
					if (isOpen) setHasOpened(true);
				}}
				items={selectItems()}
				search={
					props.searchPlaceholder
						? { placeholder: props.searchPlaceholder }
						: undefined
				}
				clearable={props.clearable && !hasEmptyItem()}
				isDisabled={props.disabled}
				aria-describedby={props.aria["aria-describedby"]}
				aria-invalid={props.aria["aria-invalid"]}
				aria-errormessage={props.aria["aria-errormessage"]}
			>
				{(item) => (
					<SendouSelectItem id={item.id} textValue={item.textValue}>
						{item.description ? (
							<span class={styles.twoLineItem}>
								<span slot="label">{item.textValue}</span>
								<span slot="description" class={styles.itemDescription}>
									{typeof item.description === "function"
										? item.description()
										: item.description}
								</span>
							</span>
						) : (
							item.textValue
						)}
					</SendouSelectItem>
				)}
			</SendouSelect>
			<FormFieldMessages
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			/>
		</div>
	);
}

function groupConsecutive<T extends { group?: string }>(items: T[]) {
	const result: Array<{ group?: string; items: T[] }> = [];

	for (const item of items) {
		const last = result.at(-1);
		if (last && last.group === item.group) {
			last.items.push(item);
		} else {
			result.push({ group: item.group, items: [item] });
		}
	}

	return result;
}
