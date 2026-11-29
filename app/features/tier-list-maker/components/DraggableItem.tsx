import {
	type AnimateLayoutChanges,
	defaultAnimateLayoutChanges,
	useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import * as DragIds from "../core/DragIds";
import type { TierListItem } from "../tier-list-maker-schemas";
import styles from "./DraggableItem.module.css";
import { TierListItemImage } from "./TierListItemImage";

/** An item entering or leaving the list mid-drag makes the others snap, otherwise the one it displaced slides over its placeholder. */
const animateLayoutChanges: AnimateLayoutChanges = (args) =>
	args.isSorting && args.previousItems !== args.items
		? false
		: defaultAnimateLayoutChanges(args);

interface DraggableItemProps {
	item: TierListItem;
	/** An item of the pool is not a drop target of its own: the pool as a whole is. */
	isInPool?: boolean;
}

export function DraggableItem({ item, isInPool = false }: DraggableItemProps) {
	const uniqueId = DragIds.itemId(item);

	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: uniqueId,
		animateLayoutChanges,
		disabled: { droppable: isInPool },
	});

	const style = {
		transform: CSS.Translate.toString(transform),
		transition,
		opacity: isDragging ? 0.3 : 1,
	};

	return (
		<div ref={setNodeRef} className={styles.item} style={style}>
			<div
				data-item-id={uniqueId}
				className={styles.hitArea}
				{...listeners}
				{...attributes}
			>
				<TierListItemImage item={item} />
			</div>
		</div>
	);
}
