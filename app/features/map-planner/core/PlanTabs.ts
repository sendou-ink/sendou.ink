/**
 * The tabs of a plan: the operations that edit a plan as a whole (an edit of one tab's board,
 * adding, removing and renaming tabs, replacing them all), each with its inverse for undo, and
 * the user actions on tabs expressed as those operations.
 */
import * as R from "remeda";
import {
	MAX_TABS,
	newId,
	type PieceRef,
	type Plan,
	type PlanDocument,
	type PlanTab,
	TAB_NAME_MAX_LENGTH,
} from "./PlanDocument";
import * as PlanOperation from "./PlanOperation";

/** One edit of a plan: of the board of one tab, or of the tabs themselves. */
export type PlanTabsOperation =
	| { type: "editBoard"; tab: string; operation: PlanOperation.PlanOperation }
	/** `index` puts it back where it was when undoing a removal, otherwise it goes last. */
	| { type: "addTab"; tab: PlanTab; index?: number }
	| { type: "removeTab"; id: string }
	| { type: "updateTab"; id: string; patch: Partial<Pick<PlanTab, "name">> }
	/** Replaces every tab, e.g. with the plan of an opened file. */
	| { type: "setTabs"; tabs: PlanTab[] };

/** A plan of one unnamed tab with the board. */
export function single(board: PlanDocument): Plan {
	return { tabs: [{ id: newId(), name: "", board }] };
}

/**
 * Applies an operation to a plan without mutating it. Returns the new plan and the operation
 * undoing it. Like `PlanOperation.apply`, an operation that can't apply or changes nothing (a
 * tab that is gone, a tab past `MAX_TABS`, removing the last tab, the name it already has) leaves the plan
 * as it is and has no inverse.
 */
export function apply(
	plan: Plan,
	operation: PlanTabsOperation,
): { plan: Plan; inverse: PlanTabsOperation | null } {
	switch (operation.type) {
		case "editBoard": {
			const index = indexOf(plan, operation.tab);
			if (index === -1) return unchanged(plan);

			const tab = plan.tabs[index];
			const result = PlanOperation.apply(tab.board, operation.operation);
			if (!result.inverse) return unchanged(plan);

			return {
				plan: {
					tabs: plan.tabs.with(index, { ...tab, board: result.document }),
				},
				inverse: {
					type: "editBoard",
					tab: operation.tab,
					operation: result.inverse,
				},
			};
		}
		case "addTab": {
			if (
				plan.tabs.length >= MAX_TABS ||
				indexOf(plan, operation.tab.id) !== -1
			) {
				return unchanged(plan);
			}

			return {
				plan: {
					tabs: plan.tabs.toSpliced(
						R.clamp(operation.index ?? plan.tabs.length, {
							min: 0,
							max: plan.tabs.length,
						}),
						0,
						operation.tab,
					),
				},
				inverse: { type: "removeTab", id: operation.tab.id },
			};
		}
		case "removeTab": {
			const index = indexOf(plan, operation.id);
			if (index === -1 || plan.tabs.length === 1) return unchanged(plan);

			return {
				plan: { tabs: plan.tabs.toSpliced(index, 1) },
				inverse: { type: "addTab", tab: plan.tabs[index], index },
			};
		}
		case "updateTab": {
			const index = indexOf(plan, operation.id);
			if (index === -1) return unchanged(plan);

			const tab = plan.tabs[index];
			const { name } = operation.patch;
			if (name === undefined || name === tab.name) return unchanged(plan);

			return {
				plan: { tabs: plan.tabs.with(index, { ...tab, name }) },
				inverse: {
					type: "updateTab",
					id: operation.id,
					patch: { name: tab.name },
				},
			};
		}
		case "setTabs": {
			if (
				operation.tabs.length === 0 ||
				operation.tabs.length > MAX_TABS ||
				R.isDeepEqual(plan.tabs, operation.tabs)
			) {
				return unchanged(plan);
			}

			return {
				plan: { tabs: operation.tabs },
				inverse: { type: "setTabs", tabs: plan.tabs },
			};
		}
	}
}

/**
 * Key telling which object an operation is about, the same for every operation on that object:
 * an object of a tab's board (see `PlanOperation.targetOf`), a tab, or the tab list as a whole.
 */
export function targetOf(operation: PlanTabsOperation) {
	switch (operation.type) {
		case "editBoard":
			return `${operation.tab}/${PlanOperation.targetOf(operation.operation)}`;
		case "addTab":
			return `tab:${operation.tab.id}`;
		case "removeTab":
		case "updateTab":
			return `tab:${operation.id}`;
		case "setTabs":
			return "tabs";
	}
}

/** The tab of `id`, if the plan has it. */
export function tabOf(plan: Plan, id: string) {
	return plan.tabs.find((tab) => tab.id === id);
}

/**
 * Adds a tab right after the tab of `sourceId`, starting as a copy of its board with ids of its
 * own. Nothing when the plan is full or the source is gone.
 */
export function addTab(plan: Plan, sourceId: string): PlanTabsOperation[] {
	const sourceIndex = indexOf(plan, sourceId);
	if (sourceIndex === -1 || plan.tabs.length >= MAX_TABS) return [];

	return [
		{
			type: "addTab",
			tab: {
				id: newId(),
				name: "",
				board: copyOf(plan.tabs[sourceIndex].board),
			},
			index: sourceIndex + 1,
		},
	];
}

/** Removes the tab. Nothing for the last tab left, a plan always has one. */
export function removeTab(plan: Plan, id: string): PlanTabsOperation[] {
	if (plan.tabs.length <= 1 || indexOf(plan, id) === -1) return [];

	return [{ type: "removeTab", id }];
}

/** Names the tab, trimmed and cut to the longest name allowed. Nothing when that is its name already. */
export function renameTab(
	plan: Plan,
	id: string,
	name: string,
): PlanTabsOperation[] {
	const tab = tabOf(plan, id);
	const nextName = name.trim().slice(0, TAB_NAME_MAX_LENGTH).trim();
	if (!tab || tab.name === nextName) return [];

	return [{ type: "updateTab", id, patch: { name: nextName } }];
}

/**
 * Turns the plan into `next`, e.g. one opened from a file or a link, so that undo brings the
 * plan from before back. Nothing when they are the same.
 */
export function replacePlan(plan: Plan, next: Plan): PlanTabsOperation[] {
	if (R.isDeepEqual(plan.tabs, next.tabs)) return [];

	return [{ type: "setTabs", tabs: next.tabs }];
}

/** The id of the tab `step` tabs after the tab of `id` (before it when negative), going around at the ends. */
export function adjacentTabId(plan: Plan, id: string, step: number) {
	const index = indexOf(plan, id);
	const count = plan.tabs.length;

	return plan.tabs[(((index + step) % count) + count) % count].id;
}

/** The board with new ids for everything that has one, so edits of the copy never touch the original's objects. */
function copyOf(board: PlanDocument): PlanDocument {
	const copiedMarkers = new Map(
		board.markers.map((marker) => [marker.id, { ...marker, id: newId() }]),
	);
	const pieceOfCopy = (piece: PieceRef): PieceRef =>
		piece.type === "marker"
			? { ...piece, id: copiedMarkers.get(piece.id)?.id ?? piece.id }
			: piece;

	return {
		...board,
		markers: [...copiedMarkers.values()],
		drawings: board.drawings.map((drawing) => {
			if (drawing.type !== "arrow") return { ...drawing, id: newId() };

			const { fromPiece, toPiece } = drawing;
			return {
				...drawing,
				id: newId(),
				...(fromPiece ? { fromPiece: pieceOfCopy(fromPiece) } : {}),
				...(toPiece ? { toPiece: pieceOfCopy(toPiece) } : {}),
			};
		}),
	};
}

function indexOf(plan: Plan, id: string) {
	return plan.tabs.findIndex((tab) => tab.id === id);
}

function unchanged(plan: Plan) {
	return { plan, inverse: null };
}
