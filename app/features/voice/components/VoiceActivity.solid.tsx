// twin-of: VoiceActivity.tsx@ce8e8e50f3c9
import clsx from "clsx";
import type { TFunction } from "i18next";
import { createSignal, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { Spinner } from "~/components/elements/Spinner";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	HeadphoneOff,
	Headphones,
	Mic,
	MicOff,
	Phone,
	PhoneOff,
	RotateCcw,
	Settings,
	Signal,
	VolumeX,
} from "~/components/icons/lucide";
import { ActivityButton } from "~/components/layout/ActivityButton";
import {
	ActivityPanel,
	ActivityPanelControls,
	ActivityPanelHeader,
} from "~/components/layout/ActivityPanel";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useVoiceActivities,
	type VoiceActivityParticipant,
	type VoiceActivityState,
	type VoiceActivity as VoiceActivityValue,
} from "../voice-activity";
import { VOICE_MAX_PARTICIPANT_VOLUME } from "../voice-constants";
import { useVoiceSnapshot } from "../voice-hooks";
import styles from "./VoiceActivity.module.css";
import { VoiceFeedbackPrompt } from "./VoiceFeedbackPrompt";
import { VoiceSettingsPanel } from "./VoiceSettingsPanel";

/** The voice call the user is in and the ones they can join, in the header. */
export function VoiceActivity() {
	const { t } = useTranslation(["common"]);
	const voices = useVoiceActivities();
	const snapshot = useVoiceSnapshot();

	const call = () => callOf(voices());
	const isConnected = () => call()?.state.status === "CONNECTED";
	const isDropped = () =>
		call()?.state.status === "FAILED" ||
		call()?.state.status === "DISCONNECTED";
	const isSilenced = () => {
		const state = call()?.state;
		return (
			state &&
			(state.deafened || (!state.micEnabled && state.inputMode === "OPEN_MIC"))
		);
	};

	return (
		// feedback on a call can outlive its room, e.g. a match that ended
		<Show when={voices().length > 0 || snapshot().pendingFeedback}>
			<ActivityButton
				label={t("common:chat.voice.title")}
				icon={<VoiceStateIcon state={call()?.state ?? null} />}
				dot={
					!call() &&
					voices().some((voice) => voice.state.participants.length > 0)
				}
				tone={
					isDropped() || (isConnected() && isSilenced())
						? "error"
						: isConnected()
							? "success"
							: undefined
				}
			>
				<VoicePanel voices={voices()} />
			</ActivityButton>
		</Show>
	);
}

function VoicePanel(props: { voices: VoiceActivityValue[] }) {
	const [view, setView] = createSignal<"main" | "settings">("main");
	const snapshot = useVoiceSnapshot();
	const callRoomId = () => callOf(props.voices)?.state.roomId;
	const openSettings = () => setView("settings");

	return (
		<Show
			when={view() === "settings" && props.voices.length > 0}
			fallback={
				<ActivityPanel>
					{snapshot().pendingFeedback ? (
						<section class={styles.room}>
							<VoiceFeedbackPrompt />
						</section>
					) : null}
					<For each={props.voices} keyed={(voice) => voice.state.roomId}>
						{(voice) => (
							<section class={styles.room}>
								{voice().state.roomId === callRoomId() ? (
									<VoiceCallSection
										voice={voice()}
										onOpenSettings={openSettings}
									/>
								) : (
									<JoinableVoiceSection
										voice={voice()}
										onOpenSettings={openSettings}
									/>
								)}
							</section>
						)}
					</For>
				</ActivityPanel>
			}
		>
			<VoiceSettingsPanel
				voice={callOf(props.voices) ?? props.voices[0]}
				onBack={() => setView("main")}
			/>
		</Show>
	);
}

function callOf(voices: VoiceActivityValue[]) {
	return voices[0]?.state.status === "AVAILABLE" ? null : (voices[0] ?? null);
}

function JoinableVoiceSection(props: {
	voice: VoiceActivityValue;
	onOpenSettings?: () => void;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<>
			<ActivityPanelHeader
				icon={<StatusDot status={props.voice.state.status} />}
				title={props.voice.state.roomTitle}
			/>
			<ParticipantList voice={props.voice} />
			<div class={styles.joinRow}>
				<SendouButton
					size="small"
					icon={<Phone />}
					onClick={() => props.voice.actions.join()}
				>
					{t("common:chat.voice.join")}
				</SendouButton>
				{props.onOpenSettings ? (
					<SendouButton
						size="small"
						shape="square"
						variant="minimal"
						icon={<Settings />}
						aria-label={t("common:chat.voice.settings.title")}
						title={t("common:chat.voice.settings.title")}
						onClick={() => props.onOpenSettings?.()}
					/>
				) : null}
			</div>
		</>
	);
}

function VoiceCallSection(props: {
	voice: VoiceActivityValue;
	onOpenSettings: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const state = () => props.voice.state;
	const actions = () => props.voice.actions;

	return (
		<>
			<ActivityPanelHeader
				icon={<StatusDot status={state().status} />}
				title={callTitle(state(), t)}
				titleClassName={clsx({
					"text-success": state().status === "CONNECTED",
					"text-error":
						state().status === "FAILED" || state().status === "DISCONNECTED",
				})}
				subtitle={state().roomTitle}
				end={
					state().status === "CONNECTED" && state().latencyMs !== null ? (
						<span class={styles.latency} title={t("common:chat.voice.latency")}>
							<Signal size={14} />
							{state().latencyMs} ms
						</span>
					) : state().status === "JOINING" ||
						state().status === "RECONNECTING" ? (
						<Spinner class={styles.spinner} />
					) : null
				}
			/>
			{state().errorKind === "MIC_NOT_FOUND" ? (
				<span class="text-warning text-xs">
					{t("common:chat.voice.micNotFound")}
				</span>
			) : null}
			<ParticipantList voice={props.voice} />
			<ActivityPanelControls>
				{state().status === "FAILED" || state().status === "DISCONNECTED" ? (
					<SendouButton
						size="small"
						variant="minimal"
						icon={<RotateCcw />}
						onClick={() => actions().join()}
					>
						{state().status === "DISCONNECTED"
							? t("common:chat.voice.rejoin")
							: t("common:chat.voice.retry")}
					</SendouButton>
				) : (
					<div class={styles.buttonGroup}>
						<MicToggle voice={props.voice} />
						<DeafenToggle voice={props.voice} />
					</div>
				)}
				<SendouButton
					size="small"
					shape="square"
					variant="minimal-destructive"
					icon={<PhoneOff />}
					aria-label={t("common:chat.voice.leave")}
					title={t("common:chat.voice.leave")}
					onClick={() => actions().leave()}
					class="ml-auto"
				/>
				<SendouButton
					size="small"
					shape="square"
					variant="minimal"
					icon={<Settings />}
					aria-label={t("common:chat.voice.settings.title")}
					title={t("common:chat.voice.settings.title")}
					onClick={() => props.onOpenSettings()}
				/>
			</ActivityPanelControls>
		</>
	);
}

function callTitle(state: VoiceActivityState, t: TFunction<["common"]>) {
	switch (state.status) {
		case "CONNECTED":
			return t("common:chat.voice.voiceConnected");
		case "RECONNECTING":
			return t("common:chat.voice.reconnecting");
		case "FAILED":
			return state.errorKind === "CONNECTION_LOST"
				? t("common:chat.voice.connectionLost")
				: t("common:chat.voice.failed");
		case "DISCONNECTED":
			return t("common:chat.voice.disconnected");
		default:
			return t("common:chat.voice.connecting");
	}
}

function kickConfirmDescription(
	roomType: VoiceActivityState["roomType"],
	t: TFunction<["common"]>,
) {
	switch (roomType) {
		case "SQ_MATCH":
		case "LOBBY_TEAM":
			return t("common:chat.voice.kickConfirm.set");
		case "SQ_GROUP":
			return t("common:chat.voice.kickConfirm.group");
		default:
			return t("common:chat.voice.kickConfirm.room");
	}
}

function VoiceStateIcon(props: { state: VoiceActivityState | null }) {
	const iconKind = () => {
		if (props.state?.status === "CONNECTED" && props.state.deafened) {
			return "DEAFENED";
		}
		if (
			props.state?.status === "CONNECTED" &&
			!props.state.micEnabled &&
			props.state.inputMode === "OPEN_MIC"
		) {
			return "MUTED";
		}

		return "LISTENING";
	};

	return (
		<>
			{iconKind() === "DEAFENED" ? (
				<HeadphoneOff class={styles.mirrored} />
			) : iconKind() === "MUTED" ? (
				<MicOff class={styles.mirrored} />
			) : (
				<Headphones />
			)}
		</>
	);
}

function StatusDot(props: { status: VoiceActivityState["status"] }) {
	return (
		<span
			class={[
				styles.statusDot,
				{
					[styles.statusDotConnected]: props.status === "CONNECTED",
					[styles.statusDotFailed]:
						props.status === "FAILED" || props.status === "DISCONNECTED",
					[styles.statusDotAvailable]: props.status === "AVAILABLE",
				},
			]}
		/>
	);
}

function ParticipantList(props: { voice: VoiceActivityValue }) {
	const [expandedKey, setExpandedKey] = createSignal<string | null>(null);

	return (
		<Show when={props.voice.state.participants.length > 0}>
			<ul class={styles.participants}>
				<For
					each={props.voice.state.participants}
					keyed={(participant) => participant.key}
				>
					{(participant) => (
						<ParticipantRow
							voice={props.voice}
							participant={participant()}
							isExpanded={expandedKey() === participant().key}
							onToggle={() =>
								setExpandedKey(
									expandedKey() === participant().key
										? null
										: participant().key,
								)
							}
						/>
					)}
				</For>
			</ul>
		</Show>
	);
}

function ParticipantRow(props: {
	voice: VoiceActivityValue;
	participant: VoiceActivityParticipant;
	isExpanded: boolean;
	onToggle: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const [isKickConfirmOpen, setIsKickConfirmOpen] = createSignal(false);
	const username = () => props.participant.user?.username ?? "?";
	const canAdjust = () =>
		props.voice.state.status !== "AVAILABLE" && !props.participant.isLocal;

	return (
		<li>
			<button
				type="button"
				class={styles.participant}
				disabled={!canAdjust()}
				aria-expanded={
					canAdjust() ? (props.isExpanded ? "true" : "false") : undefined
				}
				onClick={() => props.onToggle()}
			>
				<Avatar
					size="xxs"
					user={props.participant.user}
					identiconInput={
						props.participant.user
							? undefined
							: String(props.participant.userId)
					}
					alt={props.participant.user?.username ?? ""}
					class={clsx(
						styles.avatar,
						props.participant.speaking && styles.speaking,
					)}
				/>
				<span class="truncate">{username()}</span>
				<span class={styles.participantIcons}>
					{props.participant.volume === 0 ? (
						<VolumeX
							size={14}
							class="text-lighter"
							aria-label={t("common:chat.voice.unmuteUser")}
						/>
					) : null}
					{props.participant.muted ? (
						<MicOff size={14} class={clsx(styles.mirrored, "text-error")} />
					) : null}
					{props.participant.deafened ? (
						<HeadphoneOff
							size={14}
							class={clsx(styles.mirrored, "text-error")}
						/>
					) : null}
				</span>
			</button>
			{props.isExpanded && canAdjust() ? (
				<div class={styles.userControls}>
					<label class={styles.userVolume}>
						<span class="text-xxs text-lighter">
							{t("common:chat.voice.volume")}
						</span>
						<input
							type="range"
							min={0}
							max={VOICE_MAX_PARTICIPANT_VOLUME * 100}
							value={Math.round(props.participant.volume * 100)}
							onInput={(event) =>
								props.voice.actions.setVolume(
									props.participant.userId,
									Number(event.currentTarget.value) / 100,
								)
							}
						/>
						<span class={styles.sliderValue}>
							{Math.round(props.participant.volume * 100)}%
						</span>
					</label>
					{props.voice.state.canKick ? (
						<>
							<SendouButton
								size="small"
								variant="minimal-destructive"
								onClick={() => setIsKickConfirmOpen(true)}
							>
								{t("common:chat.voice.kick")}
							</SendouButton>
							<FormWithConfirm
								isOpen={isKickConfirmOpen()}
								onOpenChange={setIsKickConfirmOpen}
								dialogHeading={t("common:chat.voice.kickConfirm.heading", {
									user: username(),
								})}
								description={kickConfirmDescription(
									props.voice.state.roomType,
									t,
								)}
								submitButtonText={t("common:chat.voice.kick")}
								onConfirm={() =>
									props.voice.actions.kick(props.participant.userId)
								}
							/>
						</>
					) : null}
				</div>
			) : null}
		</li>
	);
}

function MicToggle(props: { voice: VoiceActivityValue }) {
	const { t } = useTranslation(["common"]);
	const state = () => props.voice.state;
	const isDisabled = () => state().status !== "CONNECTED";
	const setTalking = (talking: boolean) => {
		if (state().micEnabled !== talking) {
			props.voice.actions.setMicEnabled(talking);
		}
	};
	const label = () =>
		state().micEnabled
			? t("common:chat.voice.mute")
			: t("common:chat.voice.unmute");

	return (
		<Show
			when={state().inputMode === "PUSH_TO_TALK"}
			fallback={
				<SendouButton
					size="small"
					shape="square"
					variant={
						state().micEnabled ? "minimal-success" : "minimal-destructive"
					}
					icon={
						state().micEnabled ? <Mic /> : <MicOff class={styles.mirrored} />
					}
					isDisabled={isDisabled()}
					aria-label={label()}
					aria-pressed={state().micEnabled ? "true" : "false"}
					title={label()}
					onClick={() => props.voice.actions.setMicEnabled(!state().micEnabled)}
				/>
			}
		>
			<SendouButton
				size="small"
				shape="square"
				variant={state().micEnabled ? "minimal-success" : "minimal"}
				icon={<Mic />}
				isDisabled={isDisabled()}
				aria-label={t("common:chat.voice.holdToTalk")}
				title={t("common:chat.voice.holdToTalk")}
				class={styles.pushToTalk}
				onPointerDown={() => setTalking(true)}
				onPointerUp={() => setTalking(false)}
				onPointerCancel={() => setTalking(false)}
				onPointerLeave={() => setTalking(false)}
				onKeyDown={(event: KeyboardEvent) => {
					if (event.key === " " || event.key === "Enter") setTalking(true);
				}}
				onKeyUp={() => setTalking(false)}
				onContextMenu={(event: MouseEvent) => event.preventDefault()}
			/>
		</Show>
	);
}

function DeafenToggle(props: { voice: VoiceActivityValue }) {
	const { t } = useTranslation(["common"]);
	const state = () => props.voice.state;
	const label = () =>
		state().deafened
			? t("common:chat.voice.undeafen")
			: t("common:chat.voice.deafen");

	return (
		<SendouButton
			size="small"
			shape="square"
			variant={state().deafened ? "minimal-destructive" : "minimal-success"}
			icon={
				state().deafened ? (
					<HeadphoneOff class={styles.mirrored} />
				) : (
					<Headphones />
				)
			}
			isDisabled={state().status !== "CONNECTED"}
			aria-label={label()}
			aria-pressed={state().deafened ? "true" : "false"}
			title={label()}
			onClick={() => props.voice.actions.setDeafened(!state().deafened)}
		/>
	);
}
