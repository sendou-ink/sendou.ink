// twin-of: DraggableItem.tsx@24826fcef79a
import { onSettled } from "solid-js";
import {
	sortableAttributes,
	transformToString,
} from "~/components/DragAndDrop";
import * as DragIds from "../core/DragIds";
import { useTierListDnd } from "../tier-list-maker-dnd";
import type { TierListItem } from "../tier-list-maker-schemas";
import styles from "./DraggableItem.module.css";
import { TierListItemImage } from "./TierListItemImage";

interface DraggableItemProps {
	item: TierListItem;
	/** An item of the pool is not a drop target of its own: the pool as a whole is. */
	isInPool?: boolean;
}

export function DraggableItem(props: DraggableItemProps) {
	const dnd = useTierListDnd();
	const uniqueId = () => DragIds.itemId(props.item);
	const isDragging = () => dnd.activeId() === uniqueId();
	let node!: HTMLDivElement;

	onSettled(() =>
		dnd.registerSortable(uniqueId(), node, {
			isDroppable: !(props.isInPool ?? false),
		}),
	);

	return (
		<div
			ref={node}
			class={styles.item}
			style={{
				transform: transformToString(dnd.transformOf(uniqueId()), {
					scale: false,
				}),
				transition: dnd.transitionOf(uniqueId(), { isInPool: props.isInPool }),
				opacity: isDragging() ? "0.3" : "1",
			}}
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: role comes from sortableAttributes */}
			<div
				data-item-id={uniqueId()}
				class={styles.hitArea}
				onPointerDown={(event) => dnd.startPointerDrag(event, uniqueId(), node)}
				onKeyDown={(event) => dnd.handleKeyDown(event, uniqueId())}
				{...sortableAttributes(dnd.describedById, isDragging)}
			>
				<TierListItemImage item={props.item} />
			</div>
		</div>
	);
}
