import type { JSX } from "@solidjs/web";
import { isShallowEqual, omit } from "remeda";
import { type Accessor, createMemo, createUniqueId, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouLabel } from "~/components/elements/Label";
import { FormMessage } from "~/components/FormMessage";
import { ChevronDown, ChevronUp, Plus, Trash } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { isDeepEqual } from "~/utils/deep-equal";
import type { FormFieldProps } from "../types";
import { errorMessageId, infoMessageId } from "../utils";
import styles from "./ArrayFormField.module.css";
import { FormFieldGroup, useTranslatedTexts } from "./FormFieldWrapper";

type ArrayFormFieldProps = Omit<FormFieldProps<"array">, "field"> & {
	name: string;
	value: unknown[];
	onChange: (value: unknown[]) => void;
	/** Renders the item at `index`; both are accessors as an item keeps its row when items move. */
	renderItem: (index: Accessor<number>, name: Accessor<string>) => JSX.Element;
	isObjectArray?: boolean;
	sortable?: boolean;
	itemInitialValue?: unknown;
	addable?: boolean;
	canRemoveItem?: (itemValue: unknown, index: number) => boolean;
	disabled?: boolean;
};

export function ArrayFormField(props: ArrayFormFieldProps) {
	const { t } = useTranslation(["common"]);
	const labelId = createUniqueId();
	const { translatedLabel, translatedBottomText, translatedError } =
		useTranslatedTexts({
			label: () => props.label,
			bottomText: () => props.bottomText,
			error: () => props.error,
		});

	const min = () => props.min ?? 0;
	const count = createMemo(() => props.value.length);
	// an empty array still shows one input; the value stays empty until edited
	const minVisible = () => Math.max(min(), 1);
	const visibleCount = () => Math.max(count(), minVisible());

	const makeNewItem = () => {
		const baseValue =
			props.itemInitialValue !== undefined
				? props.itemInitialValue
				: props.isObjectArray
					? {}
					: undefined;
		return typeof baseValue === "object" && baseValue !== null
			? {
					...(baseValue as Record<string, unknown>),
					_key: crypto.randomUUID(),
				}
			: baseValue;
	};

	const handleAdd = () => {
		// pad up to the visible rows first so the added item appears below the placeholder row
		const padded = [...props.value];
		while (padded.length < visibleCount()) {
			padded.push(makeNewItem());
		}
		props.onChange([...padded, makeNewItem()]);
	};

	// an untouched item still equals the template, like the empty-array placeholder
	const isPristineItem = (item: unknown) => {
		const template = props.itemInitialValue;
		if (typeof template === "object" && template !== null) {
			if (typeof item !== "object" || item === null) return true;
			return isDeepEqual(
				omit(item as Record<string, unknown>, ["_key"]),
				template,
			);
		}
		return template === undefined
			? item === null || item === undefined || item === ""
			: isDeepEqual(item, template);
	};

	// a single pristine row is the placeholder, so no remove button; a lone edited row stays removable
	const canRemoveAt = (index: number) =>
		!props.disabled &&
		(props.canRemoveItem
			? props.canRemoveItem(props.value[index], index)
			: true) &&
		count() > min() &&
		(count() > minVisible() || !isPristineItem(props.value[index]));

	const handleRemoveAt = (index: number) => {
		const next = props.value.filter((_, i) => i !== index);
		// a lone pristine row would still fail validation on submit, so collapse to empty
		props.onChange(next.length === 1 && isPristineItem(next[0]) ? [] : next);
	};

	const rowKeys = createMemo(
		() =>
			Array.from({ length: visibleCount() }, (_, idx) =>
				props.isObjectArray ? (itemKey(props.value[idx]) ?? idx) : idx,
			),
		{ equals: isShallowEqual },
	);

	// primitive arrays render inline without the fieldset header that carries the reorder controls
	const isSortable = () =>
		Boolean(props.sortable) && Boolean(props.isObjectArray) && !props.disabled;

	const handleMoveAt = (index: number, direction: 1 | -1) => {
		const target = index + direction;
		if (target < 0 || target >= count()) return;

		const next = [...props.value];
		[next[index], next[target]] = [next[target], next[index]];
		props.onChange(next);
	};

	return (
		<FormFieldGroup
			labelledBy={translatedLabel() ? labelId : undefined}
			name={props.name}
			error={translatedError()}
			bottomText={translatedError() ? undefined : translatedBottomText()}
			class="stack md w-full"
		>
			{translatedLabel() ? (
				<div id={labelId} class="text-xs font-semi-bold">
					{translatedLabel()}
				</div>
			) : null}
			<For each={rowKeys()}>
				{(_, index) => {
					const itemName = () => `${props.name}[${index()}]`;
					// an edit replaces the array, most of the time without a change to what can be removed
					const canRemove = createMemo(() => canRemoveAt(index()));

					return (
						<>
							{props.isObjectArray ? (
								<ArrayItemFieldset
									index={index()}
									canRemove={canRemove()}
									removeButtonTestId={`${props.name}-remove-item-button`}
									onRemove={() => handleRemoveAt(index())}
									sortable={isSortable()}
									canMoveUp={index() > 0}
									canMoveDown={index() < count() - 1}
									onMoveUp={() => handleMoveAt(index(), -1)}
									onMoveDown={() => handleMoveAt(index(), 1)}
								>
									{props.renderItem(index, itemName)}
								</ArrayItemFieldset>
							) : (
								<div class={styles.itemRow}>
									<div class={styles.itemInput}>
										{props.renderItem(index, itemName)}
									</div>
									{canRemove() ? (
										<div class={styles.removeButtonColumn}>
											{/* same height as the item's label so the button lines up with the input, not the error below it */}
											<span aria-hidden="true" class={styles.labelSpacer}>
												<SendouLabel>{" "}</SendouLabel>
											</span>
											<SendouButton
												icon={<Trash />}
												aria-label="Remove item"
												size="small"
												variant="minimal-destructive"
												onClick={() => handleRemoveAt(index())}
												class={styles.removeButton}
												data-testid={`${props.name}-remove-item-button`}
											/>
										</div>
									) : null}
								</div>
							)}
						</>
					);
				}}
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
			{(props.addable ?? true) ? (
				<SendouButton
					size="small"
					variant="outlined"
					icon={<Plus />}
					onClick={handleAdd}
					isDisabled={count() >= props.max || props.disabled}
					class="m-0-auto"
					data-testid={`${props.name}-add-item-button`}
				>
					{t("common:actions.add")}
				</SendouButton>
			) : null}
		</FormFieldGroup>
	);
}

function itemKey(item: unknown) {
	return (item as { _key?: string } | null | undefined)?._key;
}

function ArrayItemFieldset(props: {
	index: number;
	children: JSX.Element;
	canRemove: boolean;
	removeButtonTestId?: string;
	onRemove: () => void;
	sortable?: boolean;
	canMoveUp?: boolean;
	canMoveDown?: boolean;
	onMoveUp?: () => void;
	onMoveDown?: () => void;
}) {
	return (
		<fieldset class={styles.card}>
			<div class={styles.header}>
				<legend class={styles.headerLabel}>#{props.index + 1}</legend>
				{props.sortable ? (
					<>
						<SendouButton
							shape="circle"
							icon={<ChevronDown />}
							aria-label="Move down"
							size="small"
							variant="minimal"
							onClick={() => props.onMoveDown?.()}
							isDisabled={!props.canMoveDown}
						/>
						<SendouButton
							shape="circle"
							icon={<ChevronUp />}
							aria-label="Move up"
							size="small"
							variant="minimal"
							onClick={() => props.onMoveUp?.()}
							isDisabled={!props.canMoveUp}
						/>
					</>
				) : null}
				<SendouButton
					class={props.canRemove ? undefined : "invisible"}
					shape="circle"
					icon={<Trash />}
					aria-label="Remove item"
					size="small"
					variant="minimal-destructive"
					onClick={() => props.onRemove()}
					isDisabled={!props.canRemove}
					data-testid={props.removeButtonTestId}
				/>
			</div>
			<div class={styles.content}>{props.children}</div>
		</fieldset>
	);
}
