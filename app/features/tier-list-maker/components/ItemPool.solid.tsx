// twin-of: ItemPool.tsx@d4a8d5f85d0f
import { For } from "solid-js";
import { useTierListState } from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import type { TierListItem } from "../tier-list-maker-schemas";
import { DraggableItem } from "./DraggableItem";
import styles from "./ItemPool.module.css";
import { TierListItemImage } from "./TierListItemImage";

export function ItemPool(props: { items: TierListItem[]; emptyText?: string }) {
	const { itemType, placementMode, selectedTierId, handleAddItemToTier } =
		useTierListState();

	return (
		<div class={styles.scroller} data-testid="item-pool">
			{props.items.length === 0 && props.emptyText ? (
				<div class={styles.empty}>{props.emptyText}</div>
			) : null}
			<div class={styles.pool} data-item-type={itemType()}>
				<For each={props.items} keyed={(item) => DragIds.itemId(item)}>
					{(item) => (
						<>
							{placementMode() === "click" ? (
								<ClickableItem
									item={item()}
									disabled={!selectedTierId()}
									onClick={() => {
										const tierId = selectedTierId();
										if (tierId) handleAddItemToTier(item(), tierId);
									}}
								/>
							) : (
								<DraggableItem item={item()} isInPool />
							)}
						</>
					)}
				</For>
			</div>
		</div>
	);
}

function ClickableItem(props: {
	item: TierListItem;
	onClick: () => void;
	disabled: boolean;
}) {
	return (
		<button
			type="button"
			data-item-id={DragIds.itemId(props.item)}
			class={styles.clickableItem}
			onClick={() => props.onClick()}
			disabled={props.disabled}
		>
			<TierListItemImage item={props.item} />
		</button>
	);
}
