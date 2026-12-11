// twin-of: CoachControls.tsx@8129d9d492ff
/**
 * Coach mode's playback bar under the video: play/pause in the middle, steps
 * back through games, lives, events and a few seconds on its left mirrored by
 * steps forward on its right (the smaller the step the closer to the middle),
 * the playback speed and swapping the map with the video. Every control has a hotkey: under the left hand a
 * keyboard row per step, its left key back and right key forward, and the
 * seconds on the arrow keys, as in most video players. On a narrow bar the
 * game and life steps and the map swap give way, their hotkeys staying.
 */
import { dynamic } from "@solidjs/web";
import { onSettled } from "solid-js";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { WithTriggerProps } from "~/components/elements/Trigger";
import {
	ChevronLeft,
	ChevronRight,
	type LucideIcon,
	MapIcon,
	Pause,
	Play,
	RotateCcw,
	RotateCw,
	SkipBack,
	SkipForward,
	StepBack,
	StepForward,
} from "~/components/icons/lucide";
import * as CoachPlayback from "../core/CoachPlayback";
import styles from "./CoachControls.module.css";

type CoachStep = "GAME" | "LIFE" | "EVENT" | "SECONDS";

interface StepControl {
	label: string;
	/** `KeyboardEvent.code`: the key's place on the keyboard, whatever its layout */
	code: string;
	icon: LucideIcon;
}

/** outermost (the largest step) first */
const STEPS: ReadonlyArray<{
	step: CoachStep;
	caption: string;
	previous: StepControl;
	next: StepControl;
}> = [
	{
		step: "GAME",
		caption: "Game",
		previous: { label: "Previous game", code: "KeyZ", icon: SkipBack },
		next: { label: "Next game", code: "KeyC", icon: SkipForward },
	},
	{
		step: "LIFE",
		caption: "Life",
		previous: { label: "Previous respawn", code: "KeyA", icon: StepBack },
		next: { label: "Next respawn", code: "KeyD", icon: StepForward },
	},
	{
		step: "EVENT",
		caption: "Event",
		previous: { label: "Previous event", code: "KeyQ", icon: ChevronLeft },
		next: { label: "Next event", code: "KeyE", icon: ChevronRight },
	},
	{
		step: "SECONDS",
		caption: `${CoachPlayback.SECONDS_STEP_S}s`,
		previous: {
			label: `Back ${CoachPlayback.SECONDS_STEP_S} seconds`,
			code: "ArrowLeft",
			icon: RotateCcw,
		},
		next: {
			label: `Forward ${CoachPlayback.SECONDS_STEP_S} seconds`,
			code: "ArrowRight",
			icon: RotateCw,
		},
	},
];

/** keys held down to keep stepping */
const REPEATING_CODES = new Set(["ArrowLeft", "ArrowRight"]);

const KEY_LABELS: Record<string, string> = {
	ArrowLeft: "←",
	ArrowRight: "→",
};

const PLAY_CODES = ["Space", "KeyK"];
const SLOWER_CODE = "KeyS";
const FASTER_CODE = "KeyW";
const MAP_CODE = "KeyM";

/** input types a key press doesn't type into */
const KEYLESS_INPUT_TYPES = new Set(["button", "checkbox", "radio", "range"]);
/** input types the arrow keys move the value of */
const ARROW_INPUT_TYPES = new Set(["radio", "range"]);

export type CoachJumps = Record<
	CoachStep,
	Record<CoachPlayback.Direction, (() => void) | null>
>;

export function CoachControls(props: {
	isPaused: boolean;
	speed: number;
	isMapBig: boolean;
	/** each step's jump; null where there's nowhere to go */
	jumps: CoachJumps;
	onTogglePlay: () => void;
	onSpeedChange: (speed: number) => void;
	onSpeedStep: (direction: CoachPlayback.Direction) => void;
	/** null while there's no map to show */
	onSwapMap: (() => void) | null;
}) {
	const hotkeyAction = (code: string) => {
		if (PLAY_CODES.includes(code)) return props.onTogglePlay;
		if (code === MAP_CODE) return props.onSwapMap;
		if (code === SLOWER_CODE || code === FASTER_CODE) {
			return () =>
				props.onSpeedStep(code === FASTER_CODE ? "next" : "previous");
		}
		for (const { step, previous, next } of STEPS) {
			if (code === previous.code) return props.jumps[step].previous;
			if (code === next.code) return props.jumps[step].next;
		}
		return null;
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (!isHotkey(event)) return;

		const action = hotkeyAction(event.code);
		if (!action) return;
		event.preventDefault();
		action();
	};

	// hotkeys work wherever focus is on the page, the video in fullscreen too
	onSettled(() => {
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	});

	const mapLabel = () =>
		props.isMapBig ? "Show the video big" : "Show the map big";

	return (
		<div class={styles.bar}>
			<div class={styles.controls}>
				<div class={[styles.side, styles.previous]}>
					{STEPS.map(({ step, caption, previous }) => (
						<StepButton
							step={step}
							control={previous}
							caption={caption}
							onPress={props.jumps[step].previous}
						/>
					))}
				</div>
				<div class={styles.playColumn}>
					<button
						type="button"
						class={styles.play}
						aria-label={props.isPaused ? "Play" : "Pause"}
						aria-keyshortcuts="Space"
						title={`${props.isPaused ? "Play" : "Pause"} (Space)`}
						onClick={() => props.onTogglePlay()}
					>
						{props.isPaused ? <Play /> : <Pause />}
					</button>
					<Keycaps keys={["Space"]} />
				</div>
				<div class={styles.side}>
					{STEPS.toReversed().map(({ step, caption, next }) => (
						<StepButton
							step={step}
							control={next}
							caption={caption}
							onPress={props.jumps[step].next}
						/>
					))}
					<div class={styles.extras}>
						<button
							type="button"
							class={[styles.control, styles.mapToggle]}
							aria-label={mapLabel()}
							aria-pressed={props.isMapBig ? "true" : "false"}
							aria-keyshortcuts="M"
							title={`${mapLabel()} (M)`}
							disabled={!props.onSwapMap}
							onClick={() => props.onSwapMap?.()}
						>
							<MapIcon />
							<span class={styles.caption}>Map</span>
							<Keycaps keys={["M"]} />
						</button>
						<SendouMenu
							trigger={
								<WithTriggerProps>
									{(triggerProps) => (
										<button
											type="button"
											class={[styles.control, styles.speed]}
											aria-label={`Playback speed ${props.speed}×`}
											title="Playback speed (S slower, W faster)"
											{...triggerProps}
										>
											<span class={styles.speedValue}>{props.speed}×</span>
											<span class={styles.caption}>Speed</span>
											<Keycaps keys={["S", "W"]} />
										</button>
									)}
								</WithTriggerProps>
							}
							placement="bottom end"
						>
							{CoachPlayback.SPEEDS.map((option) => (
								<SendouMenuItem
									isActive={option === props.speed}
									onAction={() => props.onSpeedChange(option)}
								>
									{option}×
								</SendouMenuItem>
							))}
						</SendouMenu>
					</div>
				</div>
			</div>
		</div>
	);
}

function StepButton(props: {
	step: CoachStep;
	control: StepControl;
	caption: string;
	onPress: (() => void) | null;
}) {
	const key = () =>
		KEY_LABELS[props.control.code] ?? props.control.code.replace("Key", "");
	const Icon = dynamic(() => props.control.icon);

	return (
		<button
			type="button"
			class={styles.control}
			data-step={props.step}
			aria-label={props.control.label}
			aria-keyshortcuts={props.control.code.replace("Key", "")}
			title={`${props.control.label} (${key()})`}
			disabled={!props.onPress}
			onClick={() => props.onPress?.()}
		>
			<Icon />
			<span class={styles.caption}>{props.caption}</span>
			<Keycaps keys={[key()]} />
		</button>
	);
}

function Keycaps(props: { keys: readonly string[] }) {
	return (
		<span class={styles.keycaps} aria-hidden="true">
			{props.keys.map((key) => (
				<kbd class={styles.keycap}>{key}</kbd>
			))}
		</span>
	);
}

/** A bare key press not meant for a field, menu or dialog that has focus. */
function isHotkey(event: KeyboardEvent): boolean {
	const isArrow = event.code.startsWith("Arrow");
	if (
		(event.repeat && !REPEATING_CODES.has(event.code)) ||
		event.defaultPrevented ||
		event.ctrlKey ||
		event.metaKey ||
		event.altKey ||
		event.shiftKey
	) {
		return false;
	}

	const target = event.target;
	if (!(target instanceof HTMLElement)) return true;
	if (target.closest("[popover], dialog")) return false;
	if (
		target.isContentEditable ||
		target instanceof HTMLTextAreaElement ||
		target instanceof HTMLSelectElement
	) {
		return false;
	}
	return (
		!(target instanceof HTMLInputElement) ||
		(KEYLESS_INPUT_TYPES.has(target.type) &&
			!(isArrow && ARROW_INPUT_TYPES.has(target.type)))
	);
}
