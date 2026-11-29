import { useDroppable } from "@dnd-kit/core";
import {
	rectSortingStrategy,
	SortableContext,
	useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { GripVertical, Pencil, Plus, Trash } from "lucide-react";
import type { KeyboardEvent, ReactElement } from "react";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { useTierListState } from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import * as TierLabel from "../core/TierLabel";
import {
	PRESET_COLORS,
	TIER_NAME_MAX_LENGTH,
} from "../tier-list-maker-constants";
import type { TierListMakerTier } from "../tier-list-maker-schemas";
import { DraggableItem } from "./DraggableItem";
import styles from "./TierRow.module.css";

interface TierRowProps {
	tier: TierListMakerTier;
}

export function TierRow({ tier }: TierRowProps) {
	const {
		activeItem,
		getItemsInTier,
		showTierHeaders,
		placementMode,
		selectedTierId,
		setSelectedTierId,
	} = useTierListState();

	const items = getItemsInTier(tier.id);
	const { t } = useTranslation(["tier-list-maker", "common"]);
	const { setNodeRef, over } = useDroppable({
		id: tier.id,
	});
	const itemIds = items.map(DragIds.itemId);
	const isOver =
		over !== null && (over.id === tier.id || itemIds.includes(String(over.id)));

	const combinedRef = useLockedHeightWhileDragging({
		setNodeRef,
		isDragging: activeItem !== null,
	});

	const {
		attributes,
		listeners,
		setNodeRef: setSortableNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging: isReordering,
	} = useSortable({ id: DragIds.tierSortableId(tier.id) });

	const isClickMode = placementMode === "click";
	const isSelected = isClickMode && selectedTierId === tier.id;

	const selectTierProps = isClickMode
		? {
				role: "button",
				tabIndex: 0,
				onClick: () => setSelectedTierId(tier.id),
				onKeyDown: (event: KeyboardEvent) => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						setSelectedTierId(tier.id);
					}
				},
			}
		: {};

	return (
		<div
			ref={setSortableNodeRef}
			data-tier-id={tier.id}
			className={clsx(styles.container, {
				[styles.containerReordering]: isReordering,
			})}
			style={{ transform: CSS.Translate.toString(transform), transition }}
		>
			{showTierHeaders ? (
				<TierEditorPopover
					tier={tier}
					trigger={
						<button
							type="button"
							className={styles.tierLabel}
							style={{
								backgroundColor: tier.color,
							}}
						>
							<span
								className={styles.tierName}
								style={{
									fontSize: TierLabel.fontSize(tier.name),
									color: TierLabel.textColor(tier.color),
								}}
							>
								{tier.name}
							</span>
						</button>
					}
				/>
			) : null}

			<div
				ref={combinedRef}
				className={clsx(styles.targetZone, {
					[styles.targetZoneOver]: isOver,
					[styles.targetZoneSelectable]: isClickMode,
					[styles.targetZoneSelected]: isSelected,
				})}
				{...selectTierProps}
			>
				{items.length === 0 ? (
					<div className={styles.emptyMessage}>
						{isClickMode
							? t("tier-list-maker:clickToAdd")
							: t("tier-list-maker:dropItems")}
					</div>
				) : items.length > 0 ? (
					<SortableContext items={itemIds} strategy={rectSortingStrategy}>
						{items.map((item) => (
							<DraggableItem key={DragIds.itemId(item)} item={item} />
						))}
					</SortableContext>
				) : null}
			</div>

			<div className={styles.rowActions}>
				{showTierHeaders ? null : (
					<TierEditorPopover
						tier={tier}
						trigger={
							<button
								type="button"
								className={styles.rowAction}
								aria-label={t("common:actions.edit")}
							>
								<Pencil className={styles.editIcon} />
							</button>
						}
					/>
				)}
				<button
					ref={setActivatorNodeRef}
					className={clsx(styles.rowAction, styles.dragHandle)}
					type="button"
					aria-label="Reorder tier"
					{...attributes}
					{...listeners}
				>
					<GripVertical className={styles.dragHandleIcon} />
				</button>
			</div>
		</div>
	);
}

/** The tier's name, color and delete button, opened from the tier's label or, with the labels hidden, from its edit button. */
function TierEditorPopover({
	tier,
	trigger,
}: {
	tier: TierListMakerTier;
	trigger: ReactElement<Record<string, unknown>>;
}) {
	const { t } = useTranslation(["tier-list-maker", "common"]);
	const { handleRemoveTier, handleRenameTier, handleChangeTierColor } =
		useTierListState();

	const hasCustomColor = !PRESET_COLORS.includes(tier.color);

	return (
		<SendouPopover trigger={trigger}>
			<div className={styles.popupContent}>
				<div className="stack horizontal justify-between items-center">
					<span className="font-bold text-md">
						{t("tier-list-maker:editingTier")}
					</span>
					<SendouButton
						onClick={() => handleRemoveTier(tier.id)}
						variant="minimal-destructive"
						className={styles.deleteButton}
						icon={<Trash />}
						aria-label={t("common:actions.delete")}
					/>
				</div>
				<input
					type="text"
					value={tier.name}
					onChange={(e) => handleRenameTier(tier.id, e.target.value)}
					className={styles.nameInput}
					maxLength={TIER_NAME_MAX_LENGTH}
					aria-label={t("tier-list-maker:tierName")}
					data-autofocus
				/>
				<div className={styles.colorGrid}>
					{PRESET_COLORS.map((color) => (
						<button
							key={color}
							type="button"
							className={clsx(styles.colorButton, {
								[styles.colorButtonSelected]: tier.color === color,
							})}
							style={{ backgroundColor: color }}
							onClick={() => handleChangeTierColor(tier.id, color)}
							aria-label={color}
						/>
					))}
					<label
						className={clsx(styles.colorButton, styles.customColorButton, {
							[styles.colorButtonSelected]: hasCustomColor,
							[styles.customColorButtonOnLight]:
								hasCustomColor && TierLabel.isLightColor(tier.color),
							[styles.customColorButtonOnDark]:
								hasCustomColor && !TierLabel.isLightColor(tier.color),
						})}
						style={hasCustomColor ? { backgroundColor: tier.color } : undefined}
					>
						<Plus className={styles.customColorIcon} />
						<input
							type="color"
							className={styles.customColorInput}
							value={tier.color}
							aria-label={t("tier-list-maker:custom")}
							onChange={(e) => handleChangeTierColor(tier.id, e.target.value)}
						/>
					</label>
				</div>
			</div>
		</SendouPopover>
	);
}

function useLockedHeightWhileDragging({
	setNodeRef,
	isDragging,
}: {
	setNodeRef: (node: HTMLElement | null) => void;
	isDragging: boolean;
}) {
	const ref = useRef<HTMLDivElement>(null);

	const combinedRef = (node: HTMLDivElement | null) => {
		ref.current = node;
		setNodeRef(node);
	};

	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;

		if (isDragging) {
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
	}, [isDragging]);

	return combinedRef;
}
