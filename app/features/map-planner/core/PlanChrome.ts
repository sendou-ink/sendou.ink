/**
 * What the planner's chrome (slot bar, action bar, tab bar, tool sidebar) shows of the plan, as
 * stores that change only when that does: where tokens, drawings and ink are on the map isn't
 * shown there, so dragging or painting them leaves the chrome as it is. Framework-free.
 */

import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { isDeepEqual } from "~/utils/deep-equal";
import * as Derived from "./Derived";
import {
	type MapVariant,
	type PlanPlayer,
	rainmakerCarrier,
	type SlotIndex,
	towerRiders,
} from "./PlanDocument";
import type { PlanEditor } from "./PlanEditor";
import type { PlanSelection } from "./PlanSelection";
import * as PlanTools from "./PlanTools";

export type SlotPlayer = Omit<PlanPlayer, "position"> & {
	/** Whether the token is on the map, i.e. placed and not hidden. */
	isOnMap: boolean;
};

export interface SlotsShown {
	players: Array<SlotPlayer | null>;
	teamColors: [string, string];
	rainmakerCarrier: SlotIndex | null;
	/** See `towerRiders`. */
	towerRiders: SlotIndex[];
}

export interface MapShown {
	/** `null` for a blank map. */
	stageId: StageId | null;
	mode: ModeShort;
	variant?: MapVariant;
}

export interface TabShown {
	id: string;
	name: string;
	/** `null` for a blank map. */
	stageId: StageId | null;
	mode: ModeShort;
}

export function slots(editor: PlanEditor): Derived.Derived<SlotsShown> {
	return Derived.create({
		sources: [editor],
		compute: () => {
			const document = editor.getDocument();
			return {
				players: document.slots.map((player) => {
					if (!player) return null;

					const { position, ...shown } = player;
					return { ...shown, isOnMap: position !== null && !player.hidden };
				}),
				teamColors: teamColorsOf(editor),
				rainmakerCarrier: rainmakerCarrier(document),
				towerRiders: towerRiders(document),
			};
		},
		isEqual: isDeepEqual,
	});
}

export function map(editor: PlanEditor): Derived.Derived<MapShown> {
	return Derived.create({
		sources: [editor],
		compute: () => {
			const { stageId, objective, variant } = editor.getDocument();
			return { stageId, mode: objective.mode, variant };
		},
		isEqual: isDeepEqual,
	});
}

export function tabs(editor: PlanEditor): Derived.Derived<TabShown[]> {
	return Derived.create({
		sources: [editor],
		compute: () =>
			editor.getPlan().tabs.map(({ id, name, board }) => ({
				id,
				name,
				stageId: board.stageId,
				mode: board.objective.mode,
			})),
		isEqual: isDeepEqual,
	});
}

/** The colours of the teams of the tab shown, team A's first. */
export function teamColors(
	editor: PlanEditor,
): Derived.Derived<[string, string]> {
	return Derived.create({
		sources: [editor],
		compute: () => teamColorsOf(editor),
		isEqual: isDeepEqual,
	});
}

/** The colour, size and line style the style choices show pressed, see `PlanTools.shownStyle`. */
export function drawingStyle({
	editor,
	selection,
	tools,
}: {
	editor: PlanEditor;
	selection: PlanSelection;
	tools: PlanTools.PlanTools;
}): Derived.Derived<ReturnType<typeof PlanTools.shownStyle>> {
	return Derived.create({
		sources: [editor, selection, tools],
		compute: () =>
			PlanTools.shownStyle({
				document: editor.getDocument(),
				selection: selection.get(),
				toolState: tools.get(),
			}),
		isEqual: isDeepEqual,
	});
}

function teamColorsOf(editor: PlanEditor): [string, string] {
	const [teamA, teamB] = editor.getDocument().teams;
	return [teamA.color, teamB.color];
}
