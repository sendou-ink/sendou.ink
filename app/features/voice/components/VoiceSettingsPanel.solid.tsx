// twin-of: VoiceSettingsPanel.tsx@879f4845dd0b
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	onSettled,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { SendouSwitch } from "~/components/elements/Switch";
import { ArrowLeft } from "~/components/icons/lucide";
import {
	ActivityPanel,
	ActivityPanelHeader,
	ActivityPanelSection,
} from "~/components/layout/ActivityPanel";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import { logger } from "~/utils/logger";
import * as MicInput from "../core/MicInput";
import type { VoiceActivity } from "../voice-activity";
import { canPickOutputDevice, micCapture, micTest } from "../voice-audio";
import {
	DEFAULT_DEVICE_ID,
	type VoiceSettings,
	voiceSettingsPersisted,
} from "../voice-persisted";
import styles from "./VoiceSettingsPanel.module.css";

const PROCESSING_SETTINGS = [
	{
		key: "noiseSuppression",
		label: "common:chat.voice.settings.noiseSuppression",
	},
	{
		key: "echoCancellation",
		label: "common:chat.voice.settings.echoCancellation",
	},
	{
		key: "autoGainControl",
		label: "common:chat.voice.settings.autoGainControl",
	},
] as const;

/** Devices, levels and audio processing of voice calls, opened from the header's voice panel. */
export function VoiceSettingsPanel(props: {
	voice: VoiceActivity;
	onBack: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const [settings, setSettings] = usePersistedState(voiceSettingsPersisted);
	const devices = useAudioDevices();
	const state = () => props.voice.state;
	const [micTestStatus, setMicTestStatus] = useMicTest(
		settings,
		() => state().inputMode === "PUSH_TO_TALK",
	);

	const update = (patch: Partial<VoiceSettings>) =>
		setSettings((current) => ({ ...current, ...patch }));

	return (
		<ActivityPanel class={styles.panel}>
			<ActivityPanelHeader
				icon={
					<SendouButton
						size="small"
						shape="square"
						variant="minimal"
						icon={<ArrowLeft />}
						aria-label={t("common:actions.back")}
						onClick={() => props.onBack()}
					/>
				}
				title={t("common:chat.voice.settings.title")}
			/>
			<ActivityPanelSection title={t("common:chat.voice.settings.input")}>
				<DeviceSelect
					label={t("common:chat.voice.settings.inputDevice")}
					devices={devices().input}
					selectedId={settings().inputDeviceId}
					onChange={(inputDeviceId) => update({ inputDeviceId })}
				/>
				<Slider
					label={t("common:chat.voice.settings.inputVolume")}
					value={settings().inputVolume}
					max={200}
					onChange={(inputVolume) => update({ inputVolume })}
				/>
				<div class={styles.levelRow}>
					<span class="text-xxs text-lighter">
						{t("common:chat.voice.settings.inputLevel")}
					</span>
					<div class={styles.meterRow}>
						<InputLevelMeter
							sensitivity={
								state().inputMode === "OPEN_MIC" ? settings().sensitivity : null
							}
						/>
						<SendouButton
							size="small"
							variant="minimal"
							onClick={() =>
								setMicTestStatus(micTestStatus() === "ON" ? "OFF" : "ON")
							}
						>
							{micTestStatus() === "ON"
								? t("common:chat.voice.settings.micTestStop")
								: t("common:chat.voice.settings.micTest")}
						</SendouButton>
					</div>
					{micTestStatus() === "FAILED" ? (
						<span class="text-xxs text-error">
							{t("common:chat.voice.settings.micTestFailed")}
						</span>
					) : null}
				</div>
				<SendouChipRadioGroup>
					<SendouChipRadio
						name="voice-input-mode"
						value="OPEN_MIC"
						checked={state().inputMode === "OPEN_MIC"}
						onChange={() => props.voice.actions.setInputMode("OPEN_MIC")}
					>
						{t("common:chat.voice.settings.voiceActivity")}
					</SendouChipRadio>
					<SendouChipRadio
						name="voice-input-mode"
						value="PUSH_TO_TALK"
						checked={state().inputMode === "PUSH_TO_TALK"}
						onChange={() => props.voice.actions.setInputMode("PUSH_TO_TALK")}
					>
						{t("common:chat.voice.settings.pushToTalk")}
					</SendouChipRadio>
				</SendouChipRadioGroup>
				{state().inputMode === "OPEN_MIC" ? (
					<Slider
						label={t("common:chat.voice.settings.sensitivity")}
						value={settings().sensitivity}
						max={100}
						onChange={(sensitivity) => update({ sensitivity })}
					/>
				) : (
					<span class="text-xxs text-lighter">
						{t("common:chat.voice.settings.pushToTalkHint")}
					</span>
				)}
			</ActivityPanelSection>
			<ActivityPanelSection title={t("common:chat.voice.settings.output")}>
				{canPickOutputDevice() ? (
					<DeviceSelect
						label={t("common:chat.voice.settings.outputDevice")}
						devices={devices().output}
						selectedId={settings().outputDeviceId}
						onChange={(outputDeviceId) => update({ outputDeviceId })}
					/>
				) : (
					<span class="text-xxs text-lighter">
						{t("common:chat.voice.settings.outputDeviceUnsupported")}
					</span>
				)}
				<Slider
					label={t("common:chat.voice.settings.outputVolume")}
					value={Math.min(settings().outputVolume, 100)}
					max={100}
					onChange={(outputVolume) => update({ outputVolume })}
				/>
			</ActivityPanelSection>
			<ActivityPanelSection title={t("common:chat.voice.settings.processing")}>
				{PROCESSING_SETTINGS.filter(
					({ key }) =>
						key === "noiseSuppression" || supportedConstraints()[key],
				).map(({ key, label }) => (
					<SendouSwitch
						size="small"
						isSelected={settings()[key]}
						onChange={(isSelected) => update({ [key]: isSelected })}
					>
						{t(label)}
					</SendouSwitch>
				))}
				<SendouSwitch
					size="small"
					isSelected={settings().sounds}
					onChange={(sounds) => update({ sounds })}
				>
					{t("common:chat.voice.settings.sounds")}
				</SendouSwitch>
			</ActivityPanelSection>
		</ActivityPanel>
	);
}

function DeviceSelect(props: {
	label: string;
	devices: Array<{ id: string; name: string }>;
	selectedId: string;
	onChange: (id: string) => void;
}) {
	const { t } = useTranslation(["common"]);
	const items = () => [
		{
			id: DEFAULT_DEVICE_ID,
			name: t("common:chat.voice.settings.defaultDevice"),
		},
		...props.devices.filter((device) => device.id !== DEFAULT_DEVICE_ID),
	];

	return (
		<SendouSelect
			aria-label={props.label}
			items={items()}
			selectedKey={
				items().some((item) => item.id === props.selectedId)
					? props.selectedId
					: DEFAULT_DEVICE_ID
			}
			onSelectionChange={(key) => props.onChange(String(key))}
		>
			{(item: { id: string; name: string }) => (
				<SendouSelectItem id={item.id}>{item.name}</SendouSelectItem>
			)}
		</SendouSelect>
	);
}

function Slider(props: {
	label: string;
	value: number;
	max: number;
	onChange: (value: number) => void;
}) {
	return (
		<label class={styles.slider}>
			<span class="text-xxs text-lighter">{props.label}</span>
			<input
				type="range"
				min={0}
				max={props.max}
				value={props.value}
				onInput={(event) => props.onChange(Number(event.currentTarget.value))}
			/>
			<span class={styles.sliderValue}>{props.value}%</span>
		</label>
	);
}

function InputLevelMeter(props: { sensitivity: number | null }) {
	let meter!: HTMLSpanElement;

	onSettled(() => {
		let frame = requestAnimationFrame(function draw() {
			meter.style.setProperty(
				"--level",
				`${MicInput.meterPosition(micTest.isRunning() ? micTest.level() : micCapture.level())}%`,
			);
			frame = requestAnimationFrame(draw);
		});

		return () => cancelAnimationFrame(frame);
	});

	return (
		<span
			ref={meter}
			class={styles.level}
			data-gated={String(props.sensitivity !== null)}
			style={{ "--sensitivity": `${props.sensitivity ?? 0}%` }}
		/>
	);
}

function useMicTest(
	settings: Accessor<VoiceSettings>,
	gateAlwaysOpen: Accessor<boolean>,
) {
	const [status, setStatus] = createSignal<"OFF" | "ON" | "FAILED">("OFF");
	const isOn = createMemo(() => status() === "ON");
	const isGateAlwaysOpen = createMemo(gateAlwaysOpen);
	// kept by the first effect, which runs before the second
	let latest!: { settings: VoiceSettings; gateAlwaysOpen: boolean };

	createEffect(
		() => ({
			isOn: isOn(),
			settings: settings(),
			gateAlwaysOpen: isGateAlwaysOpen(),
		}),
		(current) => {
			latest = {
				settings: current.settings,
				gateAlwaysOpen: current.gateAlwaysOpen,
			};
			if (!current.isOn) return;

			micTest.update(current.settings, {
				gateAlwaysOpen: current.gateAlwaysOpen,
			});
			micTest.setOutput({
				deviceId: current.settings.outputDeviceId,
				volume: current.settings.outputVolume,
			});
		},
	);

	createEffect(isOn, (on) => {
		if (!on) return;

		const initial = latest;
		micTest
			.start(
				initial.settings,
				{ gateAlwaysOpen: initial.gateAlwaysOpen },
				{
					deviceId: initial.settings.outputDeviceId,
					volume: initial.settings.outputVolume,
				},
			)
			.catch((error: unknown) => {
				logger.warn("Starting the mic test failed", error);
				micTest.stop();
				setStatus("FAILED");
			});

		return () => micTest.stop();
	});

	return [status, setStatus] as const;
}

function useAudioDevices() {
	const [devices, setDevices] = createSignal<{
		input: Array<{ id: string; name: string }>;
		output: Array<{ id: string; name: string }>;
	}>({ input: [], output: [] });

	onSettled(() => {
		const mediaDevices = navigator.mediaDevices;
		if (!mediaDevices?.enumerateDevices) return;

		let cancelled = false;
		const load = () => {
			void mediaDevices.enumerateDevices().then((all) => {
				if (cancelled) return;
				const ofKind = (kind: MediaDeviceKind) =>
					all
						.filter((device) => device.kind === kind && device.label)
						.map((device) => ({ id: device.deviceId, name: device.label }));
				setDevices({
					input: ofKind("audioinput"),
					output: ofKind("audiooutput"),
				});
			});
		};

		load();
		mediaDevices.addEventListener("devicechange", load);

		return () => {
			cancelled = true;
			mediaDevices.removeEventListener("devicechange", load);
		};
	});

	return devices;
}

function supportedConstraints(): MediaTrackSupportedConstraints {
	return navigator.mediaDevices?.getSupportedConstraints?.() ?? {};
}
