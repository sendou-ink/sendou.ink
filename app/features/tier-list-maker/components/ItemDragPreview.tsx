import type { TierListItem } from "../tier-list-maker-schemas";
import styles from "./ItemDragPreview.module.css";
import { TierListItemImage } from "./TierListItemImage";

interface ItemDragPreviewProps {
	item: TierListItem;
}

export function ItemDragPreview(props: ItemDragPreviewProps) {
	return (
		<div class={styles.preview}>
			<TierListItemImage item={props.item} />
		</div>
	);
}
