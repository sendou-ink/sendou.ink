// twin-of: SettingsPopover.tsx@164d55d3338a
/**
 * The settings popover, opened from ⚙ on the landing and the live header:
 * the upload, clip, game sound and GPU toggles, the retention notes, and the debug tools
 * (enabling debug mode, saving the live frame, the montage link in development). The source lives on the landing's Live card, the one place
 * it must be right.
 */
import { millisecondsInDay } from "date-fns/constants";
import { For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSwitch } from "~/components/elements/Switch";
import { Bug, Camera, Settings } from "~/components/icons/lucide";
import { useSearchParam } from "~/modules/search-params/hooks";
import { SCANNER_PAGE } from "~/utils/urls";
import { MAX_SESSIONS, SESSION_MAX_AGE_MS } from "../core/sessions";
import { scannerSearchParams } from "../scanner-search-params";
import { LIVE_CLIPS_MAX_BYTES, MAX_HISTORY_CLIPS } from "../store/clips";
import { FRAME_MAX_AGE_MS, MAX_FRAME_BYTES } from "../store/frames";
import styles from "./SettingsPopover.module.css";
import {
	AUDIO_OFFSET_LIMIT_MS,
	type AudioSource,
	CLIP_MIN_KILLS_OPTIONS,
	canPlaySourceAudio,
	updateSettings,
} from "./settings";
import { isLoggedIn } from "./upload";
import { useDebug } from "./use-debug";
import { useScannerSettings } from "./useScannerSettings";

/** a step of one frame-ish: fine enough to tune by ear, coarse enough to reach a second in a few clicks */
const AUDIO_OFFSET_STEP_MS = 25;

export function SettingsPopover(props: {
	/** set while capturing: downloads the current live frame */
	onSaveFrame?: () => void;
}) {
	const settings = useScannerSettings();
	const loggedIn = () => isLoggedIn();
	const debug = useDebug();
	const [, setDebugParam] = useSearchParam(scannerSearchParams, "debug");
	const showDevLinks = process.env.NODE_ENV === "development";
	const showSaveFrame = () => debug() && props.onSaveFrame !== undefined;
	const gpuSupported = "gpu" in navigator;
	const sourceAudioPlayable = () => canPlaySourceAudio(settings().audioSource);

	return (
		<SendouPopover
			trigger={
				<SendouButton
					variant="minimal"
					size="small"
					icon={<Settings />}
					aria-label="Settings"
				>
					Settings
				</SendouButton>
			}
			popoverClassName={styles.popover}
			placement="bottom end"
		>
			<div class={styles.settings}>
				<section class={styles.section}>
					<SendouSwitch
						size="small"
						isSelected={settings().upload}
						isDisabled={!loggedIn()}
						onChange={(upload) => updateSettings({ upload })}
					>
						{loggedIn()
							? "Upload results to sendou.ink"
							: "Upload results to sendou.ink (log in first)"}
					</SendouSwitch>
					<SendouSwitch
						size="small"
						isSelected={settings().saveClips}
						onChange={(saveClips) => updateSettings({ saveClips })}
					>
						Save clips
					</SendouSwitch>
					<SendouSwitch
						size="small"
						isSelected={sourceAudioPlayable() && settings().playSourceAudio}
						isDisabled={!sourceAudioPlayable()}
						onChange={(playSourceAudio) => updateSettings({ playSourceAudio })}
					>
						{playSourceAudioLabel(settings().audioSource)}
					</SendouSwitch>
					{sourceAudioPlayable() && settings().playSourceAudio ? (
						<div class={styles.row}>
							<label class={styles.rowLabel} for="scanner-source-audio-volume">
								Game sound volume
							</label>
							<input
								id="scanner-source-audio-volume"
								type="range"
								class={styles.range}
								min={0}
								max={100}
								step={1}
								value={Math.round(settings().sourceAudioVolume * 100)}
								onInput={(e) =>
									updateSettings({
										sourceAudioVolume: e.currentTarget.valueAsNumber / 100,
									})
								}
							/>
						</div>
					) : null}
					<SendouSwitch
						size="small"
						isSelected={gpuSupported && settings().webgpu}
						isDisabled={!gpuSupported}
						onChange={(webgpu) => updateSettings({ webgpu })}
					>
						{gpuSupported
							? "Use the graphics card"
							: "Use the graphics card (not supported by this browser)"}
					</SendouSwitch>
					<div class={styles.row}>
						<span class={styles.rowLabel}>
							Clip live games on splats in a row
						</span>
						<SendouChipRadioGroup>
							<For each={CLIP_MIN_KILLS_OPTIONS}>
								{(n) => (
									<SendouChipRadio
										name="clip-min-kills"
										value={String(n)}
										checked={settings().clipMinKills === n}
										onChange={() => updateSettings({ clipMinKills: n })}
									>
										{n}
									</SendouChipRadio>
								)}
							</For>
						</SendouChipRadioGroup>
					</div>
					<div class={styles.row}>
						<label class={styles.rowLabel} for="scanner-audio-offset">
							Clip audio offset (ms)
						</label>
						<input
							id="scanner-audio-offset"
							type="number"
							class={styles.number}
							value={settings().audioOffsetMs}
							min={-AUDIO_OFFSET_LIMIT_MS}
							max={AUDIO_OFFSET_LIMIT_MS}
							step={AUDIO_OFFSET_STEP_MS}
							onInput={(e) => {
								const value = e.currentTarget.valueAsNumber;
								if (Number.isFinite(value)) {
									updateSettings({
										audioOffsetMs: Math.max(
											-AUDIO_OFFSET_LIMIT_MS,
											Math.min(AUDIO_OFFSET_LIMIT_MS, value),
										),
									});
								}
							}}
						/>
						<span class={styles.hint}>
							Sound ahead of the picture? Raise it. Behind? Lower it. Desktop
							audio and a capture card usually need a few hundred ms.
						</span>
					</div>
				</section>
				<p class={styles.note}>
					Clip history keeps the {MAX_HISTORY_CLIPS} best; the lowest is
					replaced when full. Download what you want to keep. This session's
					clips are kept until you stop, unless clips outgrow{" "}
					{LIVE_CLIPS_MAX_BYTES / 1_000_000_000} GB: the lowest-scoring go
					first.
					<br />
					Sessions: last {SESSION_MAX_AGE_MS / millisecondsInDay} days or{" "}
					{MAX_SESSIONS} sessions.
					<br />
					Game data frames: last {FRAME_MAX_AGE_MS / millisecondsInDay} days, up
					to {MAX_FRAME_BYTES / (1024 * 1024)} MB.
				</p>
				{!debug() || showSaveFrame() || showDevLinks ? (
					<section class={styles.section}>
						<span class={styles.label}>Debug</span>
						<div class={styles.row}>
							{!debug() ? (
								<SendouButton
									size="small"
									variant="minimal"
									icon={<Bug />}
									onClick={() => setDebugParam(true)}
								>
									Enable debug
								</SendouButton>
							) : null}
							{showSaveFrame() ? (
								<SendouButton
									size="small"
									variant="minimal"
									icon={<Camera />}
									onClick={() => props.onSaveFrame?.()}
								>
									Save frame as fixture
								</SendouButton>
							) : null}
							{showDevLinks ? (
								<a
									href={scannerSearchParams.href(SCANNER_PAGE, {
										view: "montage",
									})}
								>
									Tournament montage
								</a>
							) : null}
						</div>
					</section>
				) : null}
			</div>
		</SendouPopover>
	);
}

function playSourceAudioLabel(source: AudioSource): string {
	if (source === "desktop") {
		return "Play the game sound here (not with desktop audio)";
	}
	if (source === "off")
		return "Play the game sound here (pick an audio source first)";
	return "Play the game sound here";
}

/** `2026-09-16 19:02` — the session's start as the matches CSV's source */
export function sessionLabel(startedAt: number): string {
	const d = new Date(startedAt);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
