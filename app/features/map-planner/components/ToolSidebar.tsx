import { dynamic } from "@solidjs/web";
import { createSignal } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	Circle,
	Eraser,
	type LucideIcon,
	Minus,
	MousePointer2,
	MoveUpRight,
	PaintRoller,
	Pencil,
	Redo2,
	Square,
	Trash2,
	Type,
	Undo2,
} from "~/components/icons/lucide";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as Hotkeys from "../canvas/Hotkeys";
import * as PlanChrome from "../core/PlanChrome";
import * as PlanCommands from "../core/PlanCommands";
import {
	DRAWING_SIZES,
	type DrawingSize,
	type InkCell,
	LINE_STYLES,
	type LineStyle,
} from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanHotkeys from "../core/PlanHotkeys";
import * as PlanSelection from "../core/PlanSelection";
import * as PlanTools from "../core/PlanTools";
import { useDerived } from "../hooks/useDerived";
import styles from "./ToolSidebar.module.css";

const TOOL_ICONS: Record<PlanTools.Tool, LucideIcon> = {
	select: MousePointer2,
	pen: Pencil,
	eraser: Eraser,
	arrow: MoveUpRight,
	line: Minus,
	text: Type,
	rectangle: Square,
	ellipse: Circle,
	ink: PaintRoller,
};

const COLOR_NAMES = {
	"#ffffff": "white",
	"#1a1a1a": "black",
	"#ff4d4d": "red",
	"#ff9f1a": "orange",
	"#3ddc84": "green",
	"#ff5cd6": "pink",
} as const satisfies Record<(typeof PlanTools.DRAWING_COLORS)[number], string>;

const INK_CHOICES = [
	{ value: 1, name: "teamA" },
	{ value: 2, name: "teamB" },
	{ value: 0, name: "neutral" },
] as const satisfies Array<{ value: InkCell; name: string }>;

/**
 * The drawing tools on the left of the map: the tool in hand, the colour, size and line style of
 * what it draws (with the ink tool, which team's ink and the size of the brush), deleting the selection, undo and redo.
 * With drawings selected the colour, size and line style show and restyle theirs (none pressed
 * when they differ). On narrow screens the tools and styles fold away behind a button showing
 * the tool in hand.
 */
export function ToolSidebar(props: {
	editor: PlanEditor;
	selection: PlanSelection.PlanSelection;
	tools: PlanTools.PlanTools;
	class?: string;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const editor = props.editor;
	const selection = props.selection;
	const tools = props.tools;
	const [isExpanded, setIsExpanded] = createSignal(false);
	const isMac = Hotkeys.isMac();
	const canUndo = useExternalStore(
		editor.subscribe,
		editor.canUndo,
		editor.canUndo,
	);
	const canRedo = useExternalStore(
		editor.subscribe,
		editor.canRedo,
		editor.canRedo,
	);
	const teamColors = useDerived(() => PlanChrome.teamColors(editor));
	const shown = useDerived(() =>
		PlanChrome.drawingStyle({ editor, selection, tools }),
	);
	const toolState = useExternalStore(tools.subscribe, tools.get, tools.get);
	const currentSelection = useExternalStore(
		selection.subscribe,
		selection.get,
		selection.get,
	);

	const selectedIds = () =>
		PlanSelection.selectedDrawingIds(currentSelection());

	const applyStyle = (style: {
		color?: string;
		size?: DrawingSize;
		lineStyle?: LineStyle;
	}) => PlanTools.applyStyle({ tools, editor, selection }, style);
	const ToolInHandIcon = dynamic(() => TOOL_ICONS[toolState().tool]);
	const isInkTool = () => toolState().tool === "ink";

	return (
		<div
			class={[styles.sidebar, props.class]}
			data-expanded={String(isExpanded())}
		>
			<SendouButton
				variant="minimal"
				shape="square"
				icon={<ToolInHandIcon />}
				aria-label={t("plans:drawingTools")}
				title={t("plans:drawingTools")}
				aria-expanded={isExpanded() ? "true" : "false"}
				class={styles.expandButton}
				onClick={() => setIsExpanded(!isExpanded())}
				testId="plan-tools-expand-button"
			/>
			<div class={`${styles.group} ${styles.collapsible}`}>
				{PlanTools.TOOLS.map((tool) => {
					const Icon = TOOL_ICONS[tool];
					const name = () => t(`plans:tool.${tool}`);
					return (
						<SendouButton
							variant="minimal"
							shape="square"
							icon={<Icon />}
							aria-label={name()}
							title={`${name()} (${PlanHotkeys.hint({ type: "tool", tool }, { isMac })})`}
							aria-pressed={toolState().tool === tool ? "true" : "false"}
							class={styles.toggle}
							onClick={() => {
								tools.set({ tool });
								setIsExpanded(false);
							}}
							testId={`plan-tool-${tool}`}
						/>
					);
				})}
			</div>
			{/* both stay laid out, so switching to or from the ink tool doesn't resize the sidebar */}
			<div class={`${styles.styleSlot} ${styles.collapsible}`}>
				<div class={styles.styleChoices} inert={!isInkTool()}>
					<div class={`${styles.group} ${styles.inks}`}>
						{INK_CHOICES.map(({ value, name }) => (
							<button
								type="button"
								class={[styles.swatch, { [styles.neutralSwatch]: value === 0 }]}
								style={{
									"--swatch-color":
										value === 0 ? undefined : teamColors()[value - 1],
								}}
								aria-label={t(`plans:ink.${name}`)}
								title={`${t(`plans:ink.${name}`)} (${PlanHotkeys.hint({ type: "nextInk" }, { isMac })})`}
								aria-pressed={toolState().ink === value ? "true" : "false"}
								onClick={() => tools.set({ ink: value })}
								data-testid={`plan-ink-${name}`}
							/>
						))}
					</div>
					<div class={`${styles.group} ${styles.sizes}`}>
						{DRAWING_SIZES.map((size) => (
							<button
								type="button"
								class={styles.size}
								data-size={size}
								aria-label={t(`plans:size.${size}`)}
								title={t(`plans:size.${size}`)}
								aria-pressed={toolState().inkSize === size ? "true" : "false"}
								onClick={() => tools.set({ inkSize: size })}
								data-testid={`plan-ink-size-${size}`}
							/>
						))}
					</div>
				</div>
				<div class={styles.styleChoices} inert={isInkTool()}>
					<div class={styles.group}>
						{PlanTools.DRAWING_COLORS.map((color) => (
							<button
								type="button"
								class={styles.swatch}
								style={{ "--swatch-color": color }}
								aria-label={t(`plans:color.${COLOR_NAMES[color]}`)}
								title={t(`plans:color.${COLOR_NAMES[color]}`)}
								aria-pressed={shown().color === color ? "true" : "false"}
								onMouseDown={keepFocus}
								onClick={() => applyStyle({ color })}
								data-testid={`plan-color-${COLOR_NAMES[color]}`}
							/>
						))}
					</div>
					<div class={`${styles.group} ${styles.sizes}`}>
						{DRAWING_SIZES.map((size) => (
							<button
								type="button"
								class={styles.size}
								data-size={size}
								aria-label={t(`plans:size.${size}`)}
								title={t(`plans:size.${size}`)}
								aria-pressed={shown().size === size ? "true" : "false"}
								onMouseDown={keepFocus}
								onClick={() => applyStyle({ size })}
								data-testid={`plan-size-${size}`}
							/>
						))}
					</div>
					<div class={`${styles.group} ${styles.lineStyles}`}>
						{LINE_STYLES.map((lineStyle) => (
							<button
								type="button"
								class={styles.lineStyle}
								data-line-style={lineStyle}
								aria-label={t(`plans:lineStyle.${lineStyle}`)}
								title={`${t(`plans:lineStyle.${lineStyle}`)} (${PlanHotkeys.hint({ type: "nextLineStyle" }, { isMac })})`}
								aria-pressed={
									shown().lineStyle === lineStyle ? "true" : "false"
								}
								onMouseDown={keepFocus}
								onClick={() => applyStyle({ lineStyle })}
								data-testid={`plan-line-style-${lineStyle}`}
							/>
						))}
					</div>
				</div>
			</div>
			<div class={styles.group}>
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Undo2 />}
					aria-label={t("plans:undo")}
					title={`${t("plans:undo")} (${PlanHotkeys.hint({ type: "undo" }, { isMac })})`}
					isDisabled={!canUndo()}
					onClick={() => editor.undo()}
					testId="plan-undo-button"
				/>
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Redo2 />}
					aria-label={t("plans:redo")}
					title={`${t("plans:redo")} (${PlanHotkeys.hint({ type: "redo" }, { isMac })})`}
					isDisabled={!canRedo()}
					onClick={() => editor.redo()}
					testId="plan-redo-button"
				/>
				<SendouButton
					variant="minimal-destructive"
					shape="square"
					icon={<Trash2 />}
					aria-label={t("plans:deleteSelected")}
					title={t("plans:deleteSelected")}
					isDisabled={selectedIds().length === 0}
					onClick={() =>
						editor.apply(
							PlanCommands.removeDrawings(editor.getDocument(), selectedIds()),
						)
					}
					testId="plan-delete-button"
				/>
			</div>
		</div>
	);
}

/** Keeps the focus where it is, e.g. in a label being typed, which the style then applies to. */
function keepFocus(event: MouseEvent) {
	event.preventDefault();
}
