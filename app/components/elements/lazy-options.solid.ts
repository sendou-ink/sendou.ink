/**
 * Long option lists (weapons, gear) are built when their select first opens. Until then a closed select renders
 * only its selected option, so the lists are not built while the page hydrates.
 */
import { type Accessor, createSignal } from "solid-js";

/** Whether a select has been opened, set by passing the select's open changes to `onOpenChange`. */
export function createOpenedOnce(): {
	hasOpened: Accessor<boolean>;
	onOpenChange: (isOpen: boolean) => void;
} {
	const [hasOpened, setHasOpened] = createSignal(false);

	return {
		hasOpened,
		onOpenChange: (isOpen) => {
			if (isOpen && !hasOpened()) setHasOpened(true);
		},
	};
}

/**
 * The groups a select shows and the items it shows of each. The group objects stay the caller's own (a group
 * shown with only its selected item is not a copy), so the select keeps that option when the rest are added.
 */
interface ShownGroups<Group extends { items: readonly unknown[] }> {
	groups: Group[];
	itemsOf: (group: Group) => Group["items"];
}

/** Every group with all of its items. */
export function allGroups<Group extends { items: readonly unknown[] }>(
	groups: Group[],
): ShownGroups<Group> {
	return { groups, itemsOf: (group) => group.items };
}

/** The group of the selected item with only it in, what a closed select renders. */
export function onlySelectedGroup<Group extends { items: readonly unknown[] }>(
	groups: Group[],
	isSelected: (item: Group["items"][number]) => boolean,
): ShownGroups<Group> {
	for (const group of groups) {
		const item = group.items.find(isSelected);
		if (item !== undefined) {
			return { groups: [group], itemsOf: () => [item] };
		}
	}

	return { groups: [], itemsOf: (group) => group.items };
}
