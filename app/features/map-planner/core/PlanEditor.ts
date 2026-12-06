/**
 * The live plan being edited: applies operations, keeps the undo and redo
 * history, knows which tab is shown and tells subscribers (the canvas, the
 * chrome) about every change. Framework-free, the UI subscribes to it.
 */
import type { Plan, PlanDocument } from "./PlanDocument";
import type * as PlanOperation from "./PlanOperation";
import * as PlanTabs from "./PlanTabs";

/**
 * Undo steps kept, the oldest dropped first.
 * @internal
 */
export const HISTORY_LIMIT = 200;

/** What subscribers of an editor are told after every change. */
export interface PlanChange {
	/** The board of the tab shown. */
	document: PlanDocument;
	/** The board shown before, of another tab when {@link PlanChange.switchedTab}. */
	previous: PlanDocument;
	/** What was applied, undo and redo included, in order. What multiplayer would send. */
	operations: PlanTabs.PlanTabsOperation[];
	/** Whether another tab is shown than before: picked, added, or brought back by undo or redo. */
	switchedTab: boolean;
}

/** See {@link create}. */
export interface PlanEditor {
	/** The board of the tab shown, which {@link PlanEditor.apply} edits. */
	getDocument: () => PlanDocument;
	/** The whole plan, every tab of it. */
	getPlan: () => Plan;
	getActiveTabId: () => string;
	/** Shows another tab. View state: not an undo step, but it ends the open group. */
	setActiveTab: (id: string) => void;
	/** Calls `listener` after every change, history and tab switches included, returns the unsubscribe function. */
	subscribe: (listener: (change: PlanChange) => void) => () => void;
	/** Applies the operations to the board of the tab shown, in order, as one undo step or as part of the open group. */
	apply: (
		operations: PlanOperation.PlanOperation | PlanOperation.PlanOperation[],
	) => void;
	/**
	 * Applies operations on the plan's tabs as one undo step. An added tab is shown, and so is
	 * the neighbour of a removed one that was shown.
	 */
	applyToPlan: (operations: PlanTabs.PlanTabsOperation[]) => void;
	/**
	 * Starts collecting everything applied until the matching {@link PlanEditor.endGroup} into
	 * one undo step, e.g. for a drag or a brush stroke. Groups nest, the outermost one counts.
	 */
	beginGroup: () => void;
	endGroup: () => void;
	/** Undo and redo show the tab the step was made on. */
	undo: () => void;
	redo: () => void;
	canUndo: () => boolean;
	canRedo: () => boolean;
}

/** One undo step: the inverse operations in the order they were recorded (undone last first) and the tab shown before and after it. */
interface HistoryStep {
	inverses: PlanTabs.PlanTabsOperation[];
	tabBefore: string;
	tabAfter: string;
}

/** An editor starting from `initial` (a board standing for a plan of that one tab), its first tab shown, with an empty history. */
export function create(initial: Plan | PlanDocument): PlanEditor {
	let plan = "tabs" in initial ? initial : PlanTabs.single(initial);
	let activeTabId = plan.tabs[0].id;
	const undoStack: HistoryStep[] = [];
	const redoStack: HistoryStep[] = [];
	let groupDepth = 0;
	let openGroup: HistoryStep | null = null;
	const listeners = new Set<(change: PlanChange) => void>();

	const getDocument = () =>
		(PlanTabs.tabOf(plan, activeTabId) ?? plan.tabs[0]).board;

	/** Applies the operations and shows the tab they leave the user on: a tab they added, or the one taking a removed tab's place. */
	const run = (operations: PlanTabs.PlanTabsOperation[]) => {
		const inverses: PlanTabs.PlanTabsOperation[] = [];
		const applied: PlanTabs.PlanTabsOperation[] = [];

		for (const operation of operations) {
			const activeIndex = plan.tabs.findIndex((tab) => tab.id === activeTabId);
			const result = PlanTabs.apply(plan, operation);
			if (!result.inverse) continue;

			plan = result.plan;
			inverses.push(result.inverse);
			applied.push(operation);

			if (operation.type === "addTab") {
				activeTabId = operation.tab.id;
			} else if (!PlanTabs.tabOf(plan, activeTabId)) {
				activeTabId =
					plan.tabs[
						operation.type === "removeTab"
							? Math.min(activeIndex, plan.tabs.length - 1)
							: 0
					].id;
			}
		}

		return { inverses, applied };
	};

	const notify = (
		before: { document: PlanDocument; tabId: string },
		operations: PlanTabs.PlanTabsOperation[],
	) => {
		const switchedTab = before.tabId !== activeTabId;
		if (operations.length === 0 && !switchedTab) return;

		const change: PlanChange = {
			document: getDocument(),
			previous: before.document,
			operations,
			switchedTab,
		};
		for (const listener of listeners) listener(change);
	};

	const shown = () => ({ document: getDocument(), tabId: activeTabId });

	const pushUndoStep = (step: HistoryStep) => {
		if (step.inverses.length === 0) return;

		undoStack.push(step);
		if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
	};

	/** A group ending where it began, e.g. a stroke cancelled by undoing what it did, leaves no step. */
	const closeGroup = () => {
		groupDepth = 0;
		if (!openGroup) return;

		const isNoOp = openGroup.inverses.every(
			(inverse) => PlanTabs.apply(plan, inverse).inverse === null,
		);
		if (!isNoOp) pushUndoStep({ ...openGroup, tabAfter: activeTabId });
		openGroup = null;
	};

	const travel = (direction: "undo" | "redo") => {
		if (groupDepth > 0) closeGroup();

		const [from, to] =
			direction === "undo" ? [undoStack, redoStack] : [redoStack, undoStack];
		const step = from.pop();
		if (!step) return;

		const before = shown();
		const { inverses, applied } = run(step.inverses.toReversed());
		if (inverses.length > 0) to.push({ ...step, inverses });

		const tabId = direction === "undo" ? step.tabBefore : step.tabAfter;
		if (PlanTabs.tabOf(plan, tabId)) activeTabId = tabId;
		notify(before, applied);
	};

	const applyToPlan = (operations: PlanTabs.PlanTabsOperation[]) => {
		const before = shown();
		const { inverses, applied } = run(operations);
		if (inverses.length === 0) return;

		redoStack.length = 0;
		if (groupDepth > 0) {
			openGroup ??= {
				inverses: [],
				tabBefore: before.tabId,
				tabAfter: activeTabId,
			};
			openGroup.inverses = inverses.reduce(withRecorded, openGroup.inverses);
		} else {
			pushUndoStep({
				inverses: inverses.reduce(withRecorded, []),
				tabBefore: before.tabId,
				tabAfter: activeTabId,
			});
		}
		notify(before, applied);
	};

	return {
		getDocument,
		getPlan: () => plan,
		getActiveTabId: () => activeTabId,
		setActiveTab: (id) => {
			if (id === activeTabId || !PlanTabs.tabOf(plan, id)) return;
			if (groupDepth > 0) closeGroup();

			const before = shown();
			activeTabId = id;
			notify(before, []);
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		apply: (operations) =>
			applyToPlan(
				(Array.isArray(operations) ? operations : [operations]).map(
					(operation): PlanTabs.PlanTabsOperation => ({
						type: "editBoard",
						tab: activeTabId,
						operation,
					}),
				),
			),
		applyToPlan,
		beginGroup: () => {
			groupDepth++;
		},
		endGroup: () => {
			if (groupDepth === 0) return;

			groupDepth--;
			if (groupDepth === 0) closeGroup();
		},
		undo: () => travel("undo"),
		redo: () => travel("redo"),
		canUndo: () => undoStack.length > 0 || openGroup !== null,
		canRedo: () => redoStack.length > 0,
	};
}

/**
 * Adds an inverse to a step, folding it into the step's last inverse of the same object when
 * both are updates: a drag of hundreds of moves undoes with one patch holding the values from
 * before it started. Inverses in between are of other objects, so the fold doesn't reorder
 * anything that matters.
 */
function withRecorded(
	inverses: PlanTabs.PlanTabsOperation[],
	inverse: PlanTabs.PlanTabsOperation,
): PlanTabs.PlanTabsOperation[] {
	const target = PlanTabs.targetOf(inverse);
	const earlierIndex = inverses.findLastIndex(
		(recorded) => PlanTabs.targetOf(recorded) === target,
	);
	const earlier = inverses[earlierIndex];
	if (earlier?.type !== "editBoard" || inverse.type !== "editBoard") {
		return [...inverses, inverse];
	}

	const folded = fold(earlier.operation, inverse.operation);
	if (!folded) return [...inverses, inverse];

	return inverses.with(earlierIndex, { ...earlier, operation: folded });
}

/** One operation doing what applying `later` and then `earlier` does, if they can be folded. */
function fold(
	earlier: PlanOperation.PlanOperation,
	later: PlanOperation.PlanOperation,
): PlanOperation.PlanOperation | null {
	if (earlier.type === "setInk" && later.type === "setInk") {
		const cells = new Map(later.cells);
		for (const [index, value] of earlier.cells) {
			cells.set(index, value);
		}
		return { type: "setInk", cells: [...cells] };
	}

	if (
		earlier.type !== later.type ||
		!("patch" in earlier) ||
		!("patch" in later)
	) {
		return null;
	}

	return {
		...earlier,
		patch: { ...later.patch, ...earlier.patch },
	} as PlanOperation.PlanOperation;
}
