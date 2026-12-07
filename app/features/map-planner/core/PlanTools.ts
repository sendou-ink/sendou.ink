/**
 * The drawing tool in hand and the style new drawings get. View state of one
 * user like the selection, not part of the plan: shared by the canvas and the
 * chrome, framework-free.
 */
import * as PlanCommands from "./PlanCommands";
import type {
	DrawingSize,
	InkCell,
	LineStyle,
	PlanDocument,
} from "./PlanDocument";
import type { PlanEditor } from "./PlanEditor";
import * as PlanSelection from "./PlanSelection";

/** The tools of the drawing sidebar, in its order. */
export const TOOLS = [
	"select",
	"pen",
	"eraser",
	"arrow",
	"line",
	"text",
	"rectangle",
	"ellipse",
	"ink",
] as const;

/** The fixed palette of drawings, none of them close to the default team colours. */
export const DRAWING_COLORS = [
	"#ffffff",
	"#1a1a1a",
	"#ff4d4d",
	"#ff9f1a",
	"#3ddc84",
	"#ff5cd6",
] as const;

/** See {@link TOOLS}. */
export type Tool = (typeof TOOLS)[number];

/** The tool in hand and the style of what it draws. */
interface ToolState {
	tool: Tool;
	color: string;
	size: DrawingSize;
	lineStyle: LineStyle;
	/** What the ink brush paints, `0` being neutral, i.e. erasing ink. */
	ink: InkCell;
}

/** See {@link create}. */
export interface PlanTools {
	get: () => ToolState;
	set: (patch: Partial<ToolState>) => void;
	/** Calls `listener` after every change, returns the unsubscribe function. */
	subscribe: (listener: () => void) => () => void;
}

/** The select tool in hand, new drawings white and medium sized, the brush painting team A's ink. */
export function create(): PlanTools {
	let state: ToolState = {
		tool: "select",
		color: DRAWING_COLORS[0],
		size: "M",
		lineStyle: "solid",
		ink: 1,
	};
	const listeners = new Set<() => void>();

	return {
		get: () => state,
		set: (patch) => {
			const next = { ...state, ...patch };
			if (
				next.tool === state.tool &&
				next.color === state.color &&
				next.size === state.size &&
				next.lineStyle === state.lineStyle &&
				next.ink === state.ink
			) {
				return;
			}

			state = next;
			for (const listener of listeners) listener();
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}

/** What the brush paints after `ink`: team A, team B, neutral and round again. */
export function nextInk(ink: InkCell): InkCell {
	return ((ink + 1) % 3) as InkCell;
}

/**
 * The colour, size and line style the palette shows: those of the selected drawings, `null`
 * where they differ (or for the line style, when only texts are selected), or the tools' when no
 * drawing is selected.
 */
export function shownStyle({
	document,
	selection,
	toolState,
}: {
	document: PlanDocument;
	selection: PlanSelection.Selection;
	toolState: ToolState;
}): {
	color: string | null;
	size: DrawingSize | null;
	lineStyle: LineStyle | null;
} {
	const ids = PlanSelection.selectedDrawingIds(selection);
	const selected = document.drawings.filter((drawing) =>
		ids.includes(drawing.id),
	);
	if (selected.length === 0) {
		return {
			color: toolState.color,
			size: toolState.size,
			lineStyle: toolState.lineStyle,
		};
	}

	const colors = new Set(selected.map((drawing) => drawing.color));
	const sizes = new Set(selected.map((drawing) => drawing.size));
	const lineStyles = new Set(
		selected.flatMap((drawing): LineStyle[] =>
			drawing.type === "text" ? [] : [drawing.lineStyle ?? "solid"],
		),
	);
	return {
		color: colors.size === 1 ? selected[0].color : null,
		size: sizes.size === 1 ? selected[0].size : null,
		lineStyle: lineStyles.size === 1 ? [...lineStyles][0] : null,
	};
}

/** Makes the colour, size or line style the tools' and restyles the selected drawings with it. */
export function applyStyle(
	{
		tools,
		editor,
		selection,
	}: {
		tools: PlanTools;
		editor: PlanEditor;
		selection: PlanSelection.PlanSelection;
	},
	style: { color?: string; size?: DrawingSize; lineStyle?: LineStyle },
) {
	tools.set(style);
	editor.apply(
		PlanCommands.styleDrawings(
			editor.getDocument(),
			PlanSelection.selectedDrawingIds(selection.get()),
			style,
		),
	);
}
