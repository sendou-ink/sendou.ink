/** Splits items into the shown ones and a hidden count for a "+N" indicator, never hiding just one item since it fits where "+1" would be. */
export function truncateWithOverflow<T>(items: T[], max: number) {
	const shown = items.length > max + 1 ? items.slice(0, max) : items;

	return { shown, hiddenCount: items.length - shown.length };
}

/** A copy of the array with the item at `from` moved to index `to`. */
export function arrayMove<T>(array: T[], from: number, to: number) {
	const result = [...array];
	result.splice(to, 0, result.splice(from, 1)[0]);

	return result;
}
