import clsx from "clsx";
/**
 * The capture source: one select listing every video input, a capture card
 * (else OBS Virtual Camera) preselected and a webcam used only when picked
 * by hand, and under it what clips hear: the source's own audio, the
 * desktop's sound, any audio input or nothing. Browsers reveal ids and labels only once camera permission is
 * granted, so the list is re-read whenever a capture starts or stops, and
 * opening a select while it is still anonymous asks for the permission
 * right there. Both choices are remembered in localStorage.
 */
import { createEffect, createMemo, createSignal, For } from "solid-js";
import {
	audioInputFor,
	inputsRevealed,
	isVirtualCamera,
	listMediaInputs,
	type MediaInputs,
	requestInputAccess,
	resolveVideoInput,
} from "../capture/sampler";
import { useLiveSession } from "./live-session";
import styles from "./SourceSelect.module.css";
import { type AudioSource, updateSettings } from "./settings";
import { useScannerSettings } from "./useScannerSettings";

const NO_INPUTS: MediaInputs = { video: [], audio: [] };

export function SourceSelect(props: { disabled?: boolean }) {
	const settings = useScannerSettings();
	const live = useLiveSession();
	const [inputs, setInputs] = createSignal<MediaInputs>(NO_INPUTS);
	const [revision, setRevision] = createSignal(0);

	const status = createMemo(() => live().status);
	// device enumeration is a browser API, not Solid state; a capture starting
	// is what grants the permission that reveals the list
	createEffect(
		() => [status(), revision()],
		() => {
			let stale = false;
			const load = () => {
				void listMediaInputs().then(
					(next) => {
						if (!stale) setInputs(next);
					},
					() => {},
				);
			};
			load();
			navigator.mediaDevices?.addEventListener("devicechange", load);
			return () => {
				stale = true;
				navigator.mediaDevices?.removeEventListener("devicechange", load);
			};
		},
	);

	const reveal = () => {
		if (inputsRevealed(inputs())) return;
		void requestInputAccess().then((granted) => {
			if (granted) setRevision((r) => r + 1);
		});
	};

	// before the first granted permission Chromium lists devices with empty
	// ids and labels, which would collide with the placeholder entry
	const videoInputs = () =>
		inputs().video.filter((device) => device.deviceId !== "");
	const audioInputs = () =>
		inputs().audio.filter((device) => device.deviceId !== "");
	const selected = () =>
		resolveVideoInput(videoInputs(), settings().sourceDeviceId) ?? undefined;
	const sourceAudio = () => {
		const video = selected();
		return video ? audioInputFor(video, inputs().audio) : null;
	};

	return (
		<div class={styles.source}>
			<select
				class={clsx(styles.select, "truncate")}
				aria-label="Source"
				disabled={props.disabled}
				onPointerDown={reveal}
				onKeyDown={reveal}
				value={selected()?.deviceId ?? ""}
				onChange={(e) =>
					updateSettings({ sourceDeviceId: e.currentTarget.value })
				}
			>
				{selected() ? null : (
					<option value="" disabled selected={selected() === undefined}>
						Pick the source
					</option>
				)}
				<For each={videoInputs()} keyed={(device) => device.deviceId}>
					{(device) => (
						<option
							value={device().deviceId}
							selected={selected()?.deviceId === device().deviceId}
						>
							{deviceLabel(device())}
						</option>
					)}
				</For>
			</select>
			<select
				class={clsx(styles.select, "truncate")}
				aria-label="Audio for clips"
				disabled={props.disabled}
				onPointerDown={reveal}
				onKeyDown={reveal}
				value={settings().audioSource}
				onChange={(e) =>
					updateSettings({ audioSource: e.currentTarget.value as AudioSource })
				}
			>
				<option value="source" selected={settings().audioSource === "source"}>
					Source audio
				</option>
				<option
					value="desktop"
					disabled={!supportsDesktopAudio()}
					selected={settings().audioSource === "desktop"}
				>
					Desktop audio
				</option>
				<For each={audioInputs()} keyed={(device) => device.deviceId}>
					{(device) => (
						<option
							value={`device:${device().deviceId}`}
							selected={
								settings().audioSource === `device:${device().deviceId}`
							}
						>
							{device().label || `Audio input ${device().deviceId.slice(0, 6)}`}
						</option>
					)}
				</For>
				<option value="off" selected={settings().audioSource === "off"}>
					No audio
				</option>
			</select>
			<span class={styles.audio}>
				{audioNote(settings().audioSource, selected(), sourceAudio())}
			</span>
		</div>
	);
}

function audioNote(
	source: AudioSource,
	video: MediaDeviceInfo | undefined,
	sourceAudio: MediaDeviceInfo | null,
): string {
	switch (source) {
		case "source":
			if (!video) return "audio: pick a source to use its own audio";
			return sourceAudio
				? `audio from ${sourceAudio.label || "the source"}`
				: "audio: none for this source, clips will be silent";
		case "desktop":
			return 'a share picker opens with the capture: pick a screen and tick "Also share system audio"';
		case "off":
			return "clips will be silent";
		default:
			return "clips hear this input";
	}
}

function supportsDesktopAudio(): boolean {
	return (
		typeof navigator !== "undefined" &&
		Boolean(navigator.mediaDevices?.getDisplayMedia)
	);
}

function deviceLabel(device: MediaDeviceInfo): string {
	if (isVirtualCamera(device)) return "OBS Virtual Camera (no audio)";
	return device.label || `Camera ${device.deviceId.slice(0, 6)}`;
}
