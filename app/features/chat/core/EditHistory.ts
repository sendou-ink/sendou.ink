/**
 * Undo and redo of the chat box. The box draws mentions and emotes itself, which the browser's own undo
 * can't follow, so it keeps its own: a snapshot of the draft and caret after every edit, a run of typing
 * (or of deleting) folded into one step the way text fields do.
 */

const MERGE_WINDOW_MS = 1_000;
const MAX_ENTRIES = 100;

export interface Snapshot {
	draft: string;
	caret: number;
}

/** Typing and deleting each fold into one step while they keep going, anything else is a step of its own. */
export type EditKind = "insert" | "delete" | "other";

export interface History {
	entries: Snapshot[];
	index: number;
	lastEdit: { kind: EditKind; at: number } | null;
}

/** A history holding the empty draft. */
export function create(): History {
	return { entries: [{ draft: "", caret: 0 }], index: 0, lastEdit: null };
}

/** Adds the state after an edit, dropping what could be redone. */
export function record(
	history: History,
	snapshot: Snapshot,
	kind: EditKind,
	now: number,
): History {
	const current = history.entries[history.index];
	if (current.draft === snapshot.draft) {
		return {
			...history,
			entries: history.entries.with(history.index, snapshot),
		};
	}

	const kept = history.entries.slice(0, history.index + 1);
	const merges =
		kind !== "other" &&
		history.lastEdit?.kind === kind &&
		now - history.lastEdit.at < MERGE_WINDOW_MS &&
		history.index > 0 &&
		history.index === history.entries.length - 1;
	const entries = (
		merges ? [...kept.slice(0, -1), snapshot] : [...kept, snapshot]
	).slice(-MAX_ENTRIES);

	return {
		entries,
		index: entries.length - 1,
		lastEdit: { kind, at: now },
	};
}

/** The history one step back and the snapshot to show, or `null` with nothing to undo. */
export function undo(history: History) {
	if (history.index === 0) return null;

	return step(history, history.index - 1);
}

/** The history one step forward and the snapshot to show, or `null` with nothing to redo. */
export function redo(history: History) {
	if (history.index === history.entries.length - 1) return null;

	return step(history, history.index + 1);
}

function step(history: History, index: number) {
	return {
		history: { ...history, index, lastEdit: null },
		snapshot: history.entries[index],
	};
}
