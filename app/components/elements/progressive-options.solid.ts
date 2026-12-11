/**
 * Long option lists (weapons, gear) are built in two steps when their select first opens: the groups that
 * fill the first screen, painted right away, then all of them in a task after that paint. Until the first
 * open a closed select renders only its selected option, so none of the lists are built at all.
 */
import { type Accessor, createSignal } from "solid-js";

const FIRST_SCREEN_OPTION_COUNT = 16;

export type OptionsStage = "closed" | "first-screen" | "all";

/** The stage a select's option list is in, advanced by passing the select's open changes to `onOpenChange`. */
export function createProgressiveOptions(): {
	stage: Accessor<OptionsStage>;
	onOpenChange: (isOpen: boolean) => void;
} {
	const [stage, setStage] = createSignal<OptionsStage>("closed");

	return {
		stage,
		onOpenChange: (isOpen) => {
			if (!isOpen || stage() !== "closed") return;

			setStage("first-screen");
			requestAnimationFrame(() => setTimeout(() => setStage("all"), 0));
		},
	};
}

/**
 * The first screen of options: the leading groups, the last of them cut short, plus the whole group of the
 * selected option so it can be scrolled to.
 */
export function firstScreenGroups<Group extends { items: readonly unknown[] }>(
	groups: Group[],
	isSelectedGroup: (group: Group) => boolean,
) {
	const result: Group[] = [];
	let optionCount = 0;

	for (const group of groups) {
		const room = FIRST_SCREEN_OPTION_COUNT - optionCount;
		if (isSelectedGroup(group) || room >= group.items.length) {
			result.push(group);
		} else if (room > 0) {
			result.push({ ...group, items: group.items.slice(0, room) });
		}
		optionCount += group.items.length;
	}

	return result;
}
