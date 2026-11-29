import { useTierListState } from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import type { TierListItem } from "../tier-list-maker-schemas";
import { DraggableItem } from "./DraggableItem";
import styles from "./ItemPool.module.css";
import { TierListItemImage } from "./TierListItemImage";

export function ItemPool({
	items,
	emptyText,
}: {
	items: TierListItem[];
	emptyText?: string;
}) {
	const { itemType, placementMode, selectedTierId, handleAddItemToTier } =
		useTierListState();

	return (
		<div className={styles.scroller} data-testid="item-pool">
			{items.length === 0 && emptyText ? (
				<div className={styles.empty}>{emptyText}</div>
			) : null}
			<div className={styles.pool} data-item-type={itemType}>
				{items.map((item) =>
					placementMode === "click" ? (
						<ClickableItem
							key={DragIds.itemId(item)}
							item={item}
							disabled={!selectedTierId}
							onClick={() =>
								selectedTierId && handleAddItemToTier(item, selectedTierId)
							}
						/>
					) : (
						<DraggableItem key={DragIds.itemId(item)} item={item} isInPool />
					),
				)}
			</div>
		</div>
	);
}

function ClickableItem({
	item,
	onClick,
	disabled,
}: {
	item: TierListItem;
	onClick: () => void;
	disabled: boolean;
}) {
	return (
		<button
			type="button"
			data-item-id={DragIds.itemId(item)}
			className={styles.clickableItem}
			onClick={onClick}
			disabled={disabled}
		>
			<TierListItemImage item={item} />
		</button>
	);
}
