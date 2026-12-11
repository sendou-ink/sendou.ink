// twin-of: SortableTableHeader.tsx@76a2e33e968c
import { ArrowDown, ArrowUp, ChevronsUpDown } from "~/components/icons/lucide";
import styles from "./SortableTableHeader.module.css";

type SortDirection = "asc" | "desc";

export type SortState<Key extends string = string> = {
	key: Key;
	dir: SortDirection;
} | null;

export function SortableTableHeader<Key extends string>(props: {
	label: string;
	sortKey: Key;
	sort: SortState<Key>;
	onChange: (next: SortState<Key>) => void;
}) {
	const active = () => props.sort?.key === props.sortKey;

	return (
		<th>
			<button
				type="button"
				class={styles.sortHeader}
				onClick={() => props.onChange(nextSortState(props.sort, props.sortKey))}
			>
				{props.label}
				{active() ? (
					props.sort?.dir === "asc" ? (
						<ArrowUp class={styles.sortIcon} />
					) : (
						<ArrowDown class={styles.sortIcon} />
					)
				) : (
					<ChevronsUpDown
						class={`${styles.sortIcon} ${styles.sortIconInactive}`}
						aria-hidden="true"
					/>
				)}
			</button>
		</th>
	);
}

function nextSortState<Key extends string>(
	current: SortState<Key>,
	key: Key,
): SortState<Key> {
	if (current?.key !== key) return { key, dir: "asc" };
	if (current.dir === "asc") return { key, dir: "desc" };
	return null;
}
