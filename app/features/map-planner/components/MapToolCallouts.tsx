import { For } from "solid-js";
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
export function CalloutOverlay(props: CalloutEditing & { mode: ModeShort }) {
	let drag: {
		index: number;
		start: Point;
		origin: PlanCallouts.Callout[];
		moved: boolean;
	} | null = null;

	const onPointerMove = (
		event: PointerEvent & { currentTarget: SVGSVGElement },
	) => {
		const current = drag;
		if (!current) return;

		const dx = event.clientX - current.start[0];
		const dy = event.clientY - current.start[1];
		if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
		current.moved = true;

		const scale =
			MAP_SIZE.width / event.currentTarget.getBoundingClientRect().width;
		props.onChange(
			current.origin.map((callout, index) =>
				index === current.index || event.shiftKey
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
			class={styles.overlay}
			viewBox={`0 0 ${MAP_SIZE.width} ${MAP_SIZE.height}`}
			role="application"
			aria-label="Callouts"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: the callouts are moved with the keyboard, an application region
			tabindex={0}
			onPointerMove={onPointerMove}
			onPointerUp={() => {
				drag = null;
			}}
			onPointerDown={(event) => {
				if (event.target === event.currentTarget) props.onSelect(null);
			}}
			onKeyDown={(event) => {
				const nudge = NUDGE_KEYS[event.key];
				const selected = props.selected;
				if (!nudge || selected === null) return;

				event.preventDefault();
				const by = event.shiftKey ? BIG_NUDGE : 1;
				props.onChange(
					props.callouts.map((callout, index) =>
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
			<For each={props.callouts} keyed={false}>
				{(callout, index) => {
					const lines = () => callout().text.split("\n");
					return (
						<text
							class={styles.callout}
							data-selected={String(index === props.selected)}
							data-dimmed={String(
								Boolean(
									callout().modes && !callout().modes?.includes(props.mode),
								),
							)}
							x={callout().at[0]}
							y={callout().at[1]}
							onPointerDown={(event) => {
								event.currentTarget.ownerSVGElement?.setPointerCapture(
									event.pointerId,
								);
								drag = {
									index,
									start: [event.clientX, event.clientY],
									origin: props.callouts,
									moved: false,
								};
								props.onSelect(index);
							}}
						>
							<For each={lines()} keyed={false}>
								{(line, lineIndex) => (
									<tspan
										x={callout().at[0]}
										dy={
											lineIndex === 0
												? `${-(lines().length - 1) * 0.55}em`
												: "1.1em"
										}
									>
										{line()}
									</tspan>
								)}
							</For>
						</text>
					);
				}}
			</For>
		</svg>
	);
}

/** The callout list and the editor of the selected one: text, modes, remove, and adding one. */
export function CalloutRail(
	props: CalloutEditing & {
		/** Where a new callout goes, in render pixels. */
		newCalloutAt: Point;
		onSave: () => void;
		isSaving: boolean;
		isUnsaved: boolean;
	},
) {
	const edited = () =>
		props.selected === null ? null : props.callouts[props.selected];
	const update = (patch: Partial<PlanCallouts.Callout>) =>
		props.onChange(
			props.callouts.map((callout, index) => {
				if (index !== props.selected) return callout;

				const { modes, ...rest } = { ...callout, ...patch };
				return modes && modes.length > 0 ? { ...rest, modes } : rest;
			}),
		);

	return (
		<div class={styles.rail}>
			<span class={styles.hint}>
				Drag a callout to move it (Shift moves all of them), click to edit,
				arrow keys nudge. Dimmed ones don't apply in the mode shown.
			</span>
			<SendouButton
				variant="outlined"
				size="small"
				onClick={() => {
					props.onChange([
						...props.callouts,
						{ text: "NEW", at: props.newCalloutAt },
					]);
					props.onSelect(props.callouts.length);
				}}
				testId="map-tool-add-callout"
			>
				Add callout
			</SendouButton>
			{edited() ? (
				<div class={styles.editor}>
					<textarea
						aria-label="Callout text"
						rows={2}
						maxlength={PlanCallouts.TEXT_MAX_LENGTH}
						value={edited()?.text}
						onInput={(event) => update({ text: event.currentTarget.value })}
					/>
					<div class={styles.modes}>
						{modesShort.map((modeShort) => (
							<label>
								<input
									type="checkbox"
									checked={edited()?.modes?.includes(modeShort) ?? false}
									onChange={(event) => {
										const isChecked = event.currentTarget.checked;
										update({
											modes: modesShort.filter((candidate) =>
												candidate === modeShort
													? isChecked
													: edited()?.modes?.includes(candidate),
											),
										});
									}}
								/>
								{modeShort}
							</label>
						))}
					</div>
					<span class={styles.hint}>
						No mode ticked: shown in every mode. At {edited()?.at[0]},{" "}
						{edited()?.at[1]}.
					</span>
					<SendouButton
						variant="outlined-destructive"
						size="small"
						onClick={() => {
							props.onChange(
								props.callouts.filter((_, index) => index !== props.selected),
							);
							props.onSelect(null);
						}}
					>
						Remove
					</SendouButton>
				</div>
			) : null}
			<ul class={styles.list}>
				<For each={props.callouts} keyed={false}>
					{(callout, index) => (
						<li>
							<button
								type="button"
								aria-pressed={index === props.selected ? "true" : "false"}
								onClick={() => props.onSelect(index)}
							>
								{callout().text.replaceAll("\n", " ")}
								{callout().modes ? ` [${callout().modes?.join(", ")}]` : ""}
							</button>
						</li>
					)}
				</For>
			</ul>
			<SendouButton
				onClick={() => props.onSave()}
				isPending={props.isSaving}
				isDisabled={props.callouts.some(
					(callout) => callout.text.trim() === "",
				)}
				testId="map-tool-save-callouts"
			>
				{props.isUnsaved ? "Save callouts" : "Save callouts again"}
			</SendouButton>
			<span class={styles.hint}>
				{props.callouts.length} callouts of the stage, shared by its modes
				{props.isUnsaved ? " · unsaved changes" : ""}
			</span>
		</div>
	);
}
