import * as React from "react";
import { SendouButton } from "~/components/elements/Button";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort } from "~/modules/in-game-lists/types";
import * as PlanCallouts from "../core/PlanCallouts";
import { MAP_SIZE, type Point } from "../core/PlanDocument";
import styles from "./MapToolCallouts.module.css";

/** A press that moved less than this many screen pixels is a click, not a drag. */
const DRAG_THRESHOLD = 3;
const NUDGE_KEYS: Record<string, Point> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};
const BIG_NUDGE = 10;

interface CalloutEditing {
	callouts: PlanCallouts.Callout[];
	/** Index of the callout being edited. */
	selected: number | null;
	onChange: (callouts: PlanCallouts.Callout[]) => void;
	onSelect: (index: number | null) => void;
}

/**
 * The stage's callouts over the map tool's canvas, in render coordinates: dragged to move
 * (with Shift every callout moves along), clicked to select, nudged with the arrow keys.
 * The ones that don't apply in the mode shown are dimmed.
 */
export function CalloutOverlay({
	callouts,
	selected,
	onChange,
	onSelect,
	mode,
}: CalloutEditing & { mode: ModeShort }) {
	const dragRef = React.useRef<{
		index: number;
		start: Point;
		origin: PlanCallouts.Callout[];
		moved: boolean;
	} | null>(null);

	const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
		const drag = dragRef.current;
		if (!drag) return;

		const dx = event.clientX - drag.start[0];
		const dy = event.clientY - drag.start[1];
		if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
		drag.moved = true;

		const scale =
			MAP_SIZE.width / event.currentTarget.getBoundingClientRect().width;
		onChange(
			drag.origin.map((callout, index) =>
				index === drag.index || event.shiftKey
					? {
							...callout,
							at: [
								Math.round(callout.at[0] + dx * scale),
								Math.round(callout.at[1] + dy * scale),
							],
						}
					: callout,
			),
		);
	};

	return (
		<svg
			className={styles.overlay}
			viewBox={`0 0 ${MAP_SIZE.width} ${MAP_SIZE.height}`}
			role="application"
			aria-label="Callouts"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so the arrow keys nudge the selected callout
			tabIndex={0}
			onPointerMove={onPointerMove}
			onPointerUp={() => {
				dragRef.current = null;
			}}
			onPointerDown={(event) => {
				if (event.target === event.currentTarget) onSelect(null);
			}}
			onKeyDown={(event) => {
				const nudge = NUDGE_KEYS[event.key];
				if (!nudge || selected === null) return;

				event.preventDefault();
				const by = event.shiftKey ? BIG_NUDGE : 1;
				onChange(
					callouts.map((callout, index) =>
						index === selected
							? {
									...callout,
									at: [
										callout.at[0] + nudge[0] * by,
										callout.at[1] + nudge[1] * by,
									],
								}
							: callout,
					),
				);
			}}
		>
			{callouts.map((callout, index) => {
				const lines = callout.text.split("\n");
				return (
					<text
						key={index}
						className={styles.callout}
						data-selected={index === selected}
						data-dimmed={Boolean(
							callout.modes && !callout.modes.includes(mode),
						)}
						x={callout.at[0]}
						y={callout.at[1]}
						onPointerDown={(event) => {
							event.currentTarget.ownerSVGElement?.setPointerCapture(
								event.pointerId,
							);
							dragRef.current = {
								index,
								start: [event.clientX, event.clientY],
								origin: callouts,
								moved: false,
							};
							onSelect(index);
						}}
					>
						{lines.map((line, lineIndex) => (
							<tspan
								key={lineIndex}
								x={callout.at[0]}
								dy={
									lineIndex === 0 ? `${-(lines.length - 1) * 0.55}em` : "1.1em"
								}
							>
								{line}
							</tspan>
						))}
					</text>
				);
			})}
		</svg>
	);
}

/** The callout list and the editor of the selected one: text, modes, remove, and adding one. */
export function CalloutRail({
	callouts,
	selected,
	onChange,
	onSelect,
	newCalloutAt,
	onSave,
	isSaving,
	isUnsaved,
}: CalloutEditing & {
	/** Where a new callout goes, in render pixels. */
	newCalloutAt: Point;
	onSave: () => void;
	isSaving: boolean;
	isUnsaved: boolean;
}) {
	const edited = selected === null ? null : callouts[selected];
	const update = (patch: Partial<PlanCallouts.Callout>) =>
		onChange(
			callouts.map((callout, index) => {
				if (index !== selected) return callout;

				const { modes, ...rest } = { ...callout, ...patch };
				return modes && modes.length > 0 ? { ...rest, modes } : rest;
			}),
		);

	return (
		<div className={styles.rail}>
			<span className={styles.hint}>
				Drag a callout to move it (Shift moves all of them), click to edit,
				arrow keys nudge. Dimmed ones don't apply in the mode shown.
			</span>
			<SendouButton
				variant="outlined"
				size="small"
				onClick={() => {
					onChange([...callouts, { text: "NEW", at: newCalloutAt }]);
					onSelect(callouts.length);
				}}
				testId="map-tool-add-callout"
			>
				Add callout
			</SendouButton>
			{edited ? (
				<div className={styles.editor}>
					<textarea
						aria-label="Callout text"
						rows={2}
						maxLength={PlanCallouts.TEXT_MAX_LENGTH}
						value={edited.text}
						onChange={(event) => update({ text: event.target.value })}
					/>
					<div className={styles.modes}>
						{modesShort.map((modeShort) => (
							<label key={modeShort}>
								<input
									type="checkbox"
									checked={edited.modes?.includes(modeShort) ?? false}
									onChange={(event) =>
										update({
											modes: modesShort.filter((candidate) =>
												candidate === modeShort
													? event.target.checked
													: edited.modes?.includes(candidate),
											),
										})
									}
								/>
								{modeShort}
							</label>
						))}
					</div>
					<span className={styles.hint}>
						No mode ticked: shown in every mode. At {edited.at[0]},{" "}
						{edited.at[1]}.
					</span>
					<SendouButton
						variant="outlined-destructive"
						size="small"
						onClick={() => {
							onChange(callouts.filter((_, index) => index !== selected));
							onSelect(null);
						}}
					>
						Remove
					</SendouButton>
				</div>
			) : null}
			<ul className={styles.list}>
				{callouts.map((callout, index) => (
					<li key={index}>
						<button
							type="button"
							aria-pressed={index === selected}
							onClick={() => onSelect(index)}
						>
							{callout.text.replaceAll("\n", " ")}
							{callout.modes ? ` [${callout.modes.join(", ")}]` : ""}
						</button>
					</li>
				))}
			</ul>
			<SendouButton
				onClick={onSave}
				isPending={isSaving}
				isDisabled={callouts.some((callout) => callout.text.trim() === "")}
				testId="map-tool-save-callouts"
			>
				{isUnsaved ? "Save callouts" : "Save callouts again"}
			</SendouButton>
			<span className={styles.hint}>
				{callouts.length} callouts of the stage, shared by its modes
				{isUnsaved ? " · unsaved changes" : ""}
			</span>
		</div>
	);
}
