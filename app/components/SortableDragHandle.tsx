import { GripVertical } from "./icons/lucide";
import styles from "./SortableDragHandle.module.css";
import type { createSortable } from "./sortable";

/** The grip a sortable item is dragged by, so touches elsewhere on the item still scroll. */
export function SortableDragHandle<Id extends string | number>(props: {
	id: Id;
	/** The item's name */
	label: string;
	sortable: ReturnType<typeof createSortable<Id>>;
}) {
	return (
		<button
			type="button"
			class={styles.dragHandle}
			aria-label={`${props.label} (drag to reorder)`}
			{...props.sortable.attributes(props.id)}
			{...props.sortable.handleProps(props.id)}
		>
			<GripVertical aria-hidden="true" />
		</button>
	);
}
