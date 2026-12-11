// twin-of: TierRow.tsx@2e5962e3010d
import type { JSX } from "@solidjs/web";
import { createEffect, For, onSettled } from "solid-js";
import {
	sortableAttributes,
	transformToString,
} from "~/components/DragAndDrop";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { GripVertical, Pencil, Plus, Trash } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useTierListState } from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import * as TierLabel from "../core/TierLabel";
import {
	PRESET_COLORS,
	TIER_NAME_MAX_LENGTH,
} from "../tier-list-maker-constants";
import { useTierListDnd } from "../tier-list-maker-dnd";
import type { TierListMakerTier } from "../tier-list-maker-schemas";
import { DraggableItem } from "./DraggableItem";
import styles from "./TierRow.module.css";

interface TierRowProps {
	tier: TierListMakerTier;
}

export function TierRow(props: TierRowProps) {
	const {
		activeItem,
		getItemsInTier,
		showTierHeaders,
		placementMode,
		selectedTierId,
		setSelectedTierId,
	} = useTierListState();
	const dnd = useTierListDnd();
	const { t } = useTranslation(["tier-list-maker", "common"]);

	const items = () => getItemsInTier(props.tier.id);
	const sortableId = () => DragIds.tierSortableId(props.tier.id);
	const isOver = () => {
		const over = dnd.overId();
		return (
			over !== null &&
			(over === props.tier.id || items().map(DragIds.itemId).includes(over))
		);
	};
	const isReordering = () => dnd.activeId() === sortableId();

	let container!: HTMLDivElement;
	let targetZone!: HTMLDivElement;
	let dragHandle!: HTMLButtonElement;

	onSettled(() => {
		const unregisterSortable = dnd.registerSortable(sortableId(), container, {
			isDroppable: true,
		});
		const unregisterDroppable = dnd.registerDroppable(
			props.tier.id,
			targetZone,
		);

		return () => {
			unregisterSortable();
			unregisterDroppable();
		};
	});

	useLockedHeightWhileDragging(
		() => targetZone,
		() => activeItem() !== null,
	);

	const isClickMode = () => placementMode() === "click";
	const isSelected = () => isClickMode() && selectedTierId() === props.tier.id;

	return (
		<div
			ref={container}
			data-tier-id={props.tier.id}
			class={[
				styles.container,
				{ [styles.containerReordering]: isReordering() },
			]}
			style={{
				transform: transformToString(dnd.transformOf(sortableId()), {
					scale: false,
				}),
				transition: dnd.transitionOf(sortableId()),
			}}
		>
			{showTierHeaders() ? (
				<TierEditorPopover
					tier={props.tier}
					trigger={
						<button
							type="button"
							class={styles.tierLabel}
							style={{ "background-color": props.tier.color }}
						>
							<span
								class={styles.tierName}
								style={{
									"font-size": TierLabel.fontSize(props.tier.name),
									color: TierLabel.textColor(props.tier.color),
								}}
							>
								{props.tier.name}
							</span>
						</button>
					}
				/>
			) : null}

			{/* biome-ignore lint/a11y/noStaticElementInteractions: a button in click mode */}
			<div
				ref={targetZone}
				class={[
					styles.targetZone,
					{
						[styles.targetZoneOver]: isOver(),
						[styles.targetZoneSelectable]: isClickMode(),
						[styles.targetZoneSelected]: isSelected(),
					},
				]}
				role={isClickMode() ? "button" : undefined}
				tabindex={isClickMode() ? 0 : undefined}
				onClick={() => {
					if (isClickMode()) setSelectedTierId(props.tier.id);
				}}
				onKeyDown={(event) => {
					if (!isClickMode()) return;
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						setSelectedTierId(props.tier.id);
					}
				}}
			>
				{items().length === 0 ? (
					<div class={styles.emptyMessage}>
						{isClickMode()
							? t("tier-list-maker:clickToAdd")
							: t("tier-list-maker:dropItems")}
					</div>
				) : (
					<For each={items()} keyed={(item) => DragIds.itemId(item)}>
						{(item) => <DraggableItem item={item()} />}
					</For>
				)}
			</div>

			<div class={styles.rowActions}>
				{showTierHeaders() ? null : (
					<TierEditorPopover
						tier={props.tier}
						trigger={
							<button
								type="button"
								class={styles.rowAction}
								aria-label={t("common:actions.edit")}
							>
								<Pencil class={styles.editIcon} />
							</button>
						}
					/>
				)}
				<button
					ref={dragHandle}
					class={[styles.rowAction, styles.dragHandle]}
					type="button"
					aria-label="Reorder tier"
					{...sortableAttributes(dnd.describedById, isReordering)}
					onPointerDown={(event) =>
						dnd.startPointerDrag(event, sortableId(), dragHandle)
					}
					onKeyDown={(event) => dnd.handleKeyDown(event, sortableId())}
				>
					<GripVertical class={styles.dragHandleIcon} />
				</button>
			</div>
		</div>
	);
}

/** The tier's name, color and delete button, opened from the tier's label or, with the labels hidden, from its edit button. */
function TierEditorPopover(props: {
	tier: TierListMakerTier;
	trigger: JSX.Element;
}) {
	const { t } = useTranslation(["tier-list-maker", "common"]);
	const { handleRemoveTier, handleRenameTier, handleChangeTierColor } =
		useTierListState();

	const hasCustomColor = () => !PRESET_COLORS.includes(props.tier.color);

	return (
		<SendouPopover trigger={props.trigger}>
			<div class={styles.popupContent}>
				<div class="stack horizontal justify-between items-center">
					<span class="font-bold text-md">
						{t("tier-list-maker:editingTier")}
					</span>
					<SendouButton
						onClick={() => handleRemoveTier(props.tier.id)}
						variant="minimal-destructive"
						class={styles.deleteButton}
						icon={<Trash />}
						aria-label={t("common:actions.delete")}
					/>
				</div>
				<input
					type="text"
					value={props.tier.name}
					onInput={(e) =>
						handleRenameTier(props.tier.id, e.currentTarget.value)
					}
					class={styles.nameInput}
					maxlength={TIER_NAME_MAX_LENGTH}
					aria-label={t("tier-list-maker:tierName")}
					data-autofocus
				/>
				<div class={styles.colorGrid}>
					<For each={PRESET_COLORS}>
						{(color) => (
							<button
								type="button"
								class={[
									styles.colorButton,
									{ [styles.colorButtonSelected]: props.tier.color === color },
								]}
								style={{ "background-color": color }}
								onClick={() => handleChangeTierColor(props.tier.id, color)}
								aria-label={color}
							/>
						)}
					</For>
					<label
						class={[
							styles.colorButton,
							styles.customColorButton,
							{
								[styles.colorButtonSelected]: hasCustomColor(),
								[styles.customColorButtonOnLight]:
									hasCustomColor() && TierLabel.isLightColor(props.tier.color),
								[styles.customColorButtonOnDark]:
									hasCustomColor() && !TierLabel.isLightColor(props.tier.color),
							},
						]}
						style={
							hasCustomColor()
								? { "background-color": props.tier.color }
								: undefined
						}
					>
						<Plus class={styles.customColorIcon} />
						<input
							type="color"
							class={styles.customColorInput}
							value={props.tier.color}
							aria-label={t("tier-list-maker:custom")}
							onInput={(e) =>
								handleChangeTierColor(props.tier.id, e.currentTarget.value)
							}
						/>
					</label>
				</div>
			</div>
		</SendouPopover>
	);
}

/** Keeps the tier's height while an item is dragged, so items moving in and out don't shift the rows under the pointer. */
function useLockedHeightWhileDragging(
	element: () => HTMLDivElement,
	isDragging: () => boolean,
) {
	createEffect(isDragging, (dragging) => {
		const el = element();
		if (!el) return;

		if (dragging) {
			const rect = el.getBoundingClientRect();
			const firstItem = el.firstElementChild;
			const topOffset = firstItem
				? firstItem.getBoundingClientRect().top - rect.top
				: undefined;

			el.style.height = `${rect.height}px`;
			el.style.overflow = "hidden";

			if (topOffset !== undefined) {
				el.style.alignContent = "flex-start";
				el.style.paddingTop = `${topOffset}px`;
			}
		} else {
			el.style.height = "";
			el.style.overflow = "";
			el.style.alignContent = "";
			el.style.paddingTop = "";
		}
	});
}
