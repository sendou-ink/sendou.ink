// twin-of: VoiceCall.tsx@65387d81235c
import Daily, {
	type DailyCall,
	type DailyEvent,
	type DailyEventObject,
	type DailyMeetingState,
	type DailyParticipant,
	type DailyParticipantsObject,
	type DailyTrackState,
} from "@daily-co/daily-js";
import * as R from "remeda";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	For,
	onSettled,
	Show,
	useContext,
} from "solid-js";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { logger } from "~/utils/logger";
import {
	canPickOutputDevice,
	MicCaptureError,
	micCapture,
	type PlaybackBoost,
	voicePlayback,
} from "../voice-audio";
import { type VoiceCallParticipant, voiceClient } from "../voice-client";
import { VOICE_TELEMETRY_INTERVAL_MS } from "../voice-constants";
import { useVoiceSnapshot } from "../voice-hooks";
import { DEFAULT_DEVICE_ID, voiceSettingsPersisted } from "../voice-persisted";

const SPEAKING_LEVEL = 0.04;
const TELEMETRY_TICK_MS = 1_000;
const LATENCY_POLL_MS = 2_000;
const WATCHED_CONNECTIONS = ["signaling", "sfu"];

const audioElements = new Set<HTMLAudioElement>();
let previousTeardown: Promise<void> = Promise.resolve();
let pendingMic: Promise<boolean> | null = null;

/** The call object and the state of it the call's parts share, what daily-react's provider kept. */
interface DailyScope {
	daily: DailyCall;
	isJoined: Accessor<boolean>;
	/** Session ids of everyone in the call, the local participant included. */
	sessionIds: Accessor<string[]>;
	localSessionId: Accessor<string | null>;
}

const DailyScopeContext = createContext<DailyScope>();

export function VoiceCall(props: {
	roomId: number;
	roomUrl: string;
	token: string;
}) {
	const [createdCallObject, setCallObject] = createSignal<DailyCall | null>(
		null,
	);
	const joinUrl = createMemo(() => props.roomUrl);
	const joinToken = createMemo(() => props.token);

	onSettled(() => {
		let unmounted = false;
		let created: DailyCall | null = null;

		const setup = previousTeardown.then(() => {
			if (unmounted) return;

			// the mic is only acquired on unmute, see `ensureMic`
			const newCallObject = Daily.createCallObject({
				audioSource: false,
				videoSource: false,
				startVideoOff: true,
				startAudioOff: true,
				subscribeToTracksAutomatically: true,
			});
			created = newCallObject;
			setCallObject(() => newCallObject);
		});

		return () => {
			unmounted = true;
			previousTeardown = setup
				.then(() => (created ? teardownCallObject(created) : undefined))
				.finally(() => micCapture.stop())
				.catch((error: unknown) => {
					logger.error("Tearing down the voice call failed", error);
				});
		};
	});

	createEffect(
		() => ({
			callObject: createdCallObject(),
			roomUrl: joinUrl(),
			token: joinToken(),
		}),
		({ callObject, roomUrl, token }) => {
			if (!callObject) return;

			let superseded = false;

			callObject.setLocalVideo(false);
			voiceClient.registerCallHandle({
				setLocalAudio: (enabled) => callObject.setLocalAudio(enabled),
				ensureMic: (options) => ensureMic(callObject, options),
				leave: () => callObject.leave(),
				resumeAudio: () => {
					micCapture.resume();
					void voicePlayback.resume().catch(flagIfAutoplayBlocked);
					for (const audio of audioElements) {
						void audio.play().catch(flagIfAutoplayBlocked);
					}
				},
			});

			callObject
				.join({ url: roomUrl, token, startVideoOff: true, startAudioOff: true })
				.then(() => {
					if (superseded) return;
					voiceClient.markConnected(callObject.participants().local.session_id);
				})
				.catch((error: unknown) => {
					if (superseded) return;
					logger.error("Joining the voice call failed", error);
					voiceClient.markFailed("JOIN_FAILED", String(error));
				});

			return () => {
				superseded = true;
				voiceClient.registerCallHandle(null);
			};
		},
	);

	return (
		<Show when={createdCallObject()} keyed>
			{(daily) => {
				const scope = createDailyScope(daily);

				return (
					<DailyScopeContext value={scope}>
						<CallEvents roomId={props.roomId} />
						<MicSettingsSync />
						<DeafenedSync />
						<ParticipantsSync />
						<RemoteAudio />
						<Telemetry />
						<Latency />
						<ScreenWakeLock />
						<ResumeCheck />
					</DailyScopeContext>
				);
			}}
		</Show>
	);
}

/** The meeting state and participants of the call, followed from its events like daily-react's provider did. */
function createDailyScope(daily: DailyCall): DailyScope {
	const [meetingState, setMeetingState] = createSignal<DailyMeetingState>(
		daily.meetingState(),
	);
	const [participants, setParticipants] = createSignal<
		Array<{ sessionId: string; isLocal: boolean }>
	>(participantEntries(daily.participants()));

	onSettled(() => {
		const updateMeetingState = () => setMeetingState(daily.meetingState());
		const initParticipants = (all: DailyParticipantsObject) => {
			if (!all.local) return;
			setParticipants(participantEntries(all));
		};
		const clearParticipants = () => setParticipants([]);

		return combineCleanups([
			onDailyEvent(daily, "loading", updateMeetingState),
			onDailyEvent(daily, "loaded", updateMeetingState),
			onDailyEvent(daily, "joining-meeting", () => {
				updateMeetingState();
				initParticipants(daily.participants());
			}),
			onDailyEvent(daily, "joined-meeting", (event) => {
				updateMeetingState();
				initParticipants(event.participants);
			}),
			onDailyEvent(daily, "left-meeting", () => {
				updateMeetingState();
				clearParticipants();
			}),
			onDailyEvent(daily, "error", updateMeetingState),
			onDailyEvent(daily, "call-instance-destroyed", () => {
				setMeetingState("new");
				clearParticipants();
			}),
			onDailyEvent(daily, "participant-joined", (event) => {
				const { session_id: sessionId, local: isLocal } = event.participant;
				setParticipants((previous) =>
					previous.some((entry) => entry.sessionId === sessionId)
						? previous
						: [...previous, { sessionId, isLocal }],
				);
			}),
			onDailyEvent(daily, "participant-updated", (event) => {
				const { session_id: sessionId, local: isLocal } = event.participant;
				if (!isLocal) return;
				setParticipants((previous) =>
					previous.some((entry) => entry.sessionId === sessionId)
						? previous
						: [
								...previous.filter((entry) => !entry.isLocal),
								{ sessionId, isLocal },
							],
				);
			}),
			onDailyEvent(daily, "participant-left", (event) => {
				const sessionId = event.participant.session_id;
				setParticipants((previous) =>
					previous.filter((entry) => entry.sessionId !== sessionId),
				);
			}),
		]);
	});

	return {
		daily,
		isJoined: createMemo(() => meetingState() === "joined-meeting"),
		sessionIds: createMemo(
			() => participants().map((entry) => entry.sessionId),
			{ equals: isSameIds },
		),
		localSessionId: createMemo(
			() => participants().find((entry) => entry.isLocal)?.sessionId ?? null,
		),
	};
}

function CallEvents(props: { roomId: number }) {
	const interruptedConnections = new Set<string>();

	useDailyEvent("error", (event) => {
		switch (event.error?.type) {
			case "exp-token": {
				void voiceClient.leave("TOKEN_EXPIRED").then(() => {
					if (document.visibilityState === "visible") {
						void voiceClient.join(props.roomId);
					}
				});
				return;
			}
			case "ejected":
			case "exp-room": {
				void voiceClient.leave("EJECTED");
				return;
			}
			case "connection-error": {
				void voiceClient.reconnect(event.errorMsg);
				return;
			}
			default: {
				voiceClient.markFailed("JOIN_FAILED", event.errorMsg);
			}
		}
	});

	useDailyEvent("network-connection", (event) => {
		if (!WATCHED_CONNECTIONS.includes(event.type)) return;

		if (event.event === "interrupted") interruptedConnections.add(event.type);
		if (event.event === "connected") interruptedConnections.delete(event.type);
		voiceClient.setConnectionInterrupted(interruptedConnections.size > 0);
	});

	useDailyEvent("camera-error", (event) => {
		const { error } = event;
		if (error.type === "permissions") {
			voiceClient.flagError("MIC_DENIED", error.msg);
		} else if (error.type === "not-found") {
			voiceClient.flagError("MIC_NOT_FOUND", error.msg);
		}
	});

	return null;
}

function MicSettingsSync() {
	const [settings] = usePersistedState(voiceSettingsPersisted);
	const snapshot = useVoiceSnapshot();
	const gateAlwaysOpen = createMemo(
		() => snapshot().call?.inputMode === "PUSH_TO_TALK",
	);

	createEffect(
		() => ({ settings: settings(), gateAlwaysOpen: gateAlwaysOpen() }),
		(current) => {
			micCapture.update(current.settings, {
				gateAlwaysOpen: current.gateAlwaysOpen,
			});
		},
	);

	return null;
}

function DeafenedSync() {
	const { daily, isJoined } = useContext(DailyScopeContext);
	const snapshot = useVoiceSnapshot();
	const deafened = createMemo(() => snapshot().call?.deafened ?? false);

	createEffect(
		() => ({ isJoined: isJoined(), deafened: deafened() }),
		(current) => {
			if (!current.isJoined) return;

			daily
				.setUserData({ deafened: current.deafened })
				.catch((error: unknown) => {
					logger.warn("Sharing the deafen state failed", error);
				});
		},
	);

	return null;
}

function ParticipantsSync() {
	const { daily, sessionIds } = useContext(DailyScopeContext);

	const sync = () => voiceClient.updateParticipants(participantsOf(daily));

	useDailyEvent("participant-joined", sync);
	useDailyEvent("participant-updated", sync);
	useDailyEvent("participant-left", sync);
	useDailyEvent("joined-meeting", sync);

	return (
		<For each={sessionIds()}>
			{(sessionId) => <SpeakingObserver sessionId={sessionId} />}
		</For>
	);
}

function SpeakingObserver(props: { sessionId: string }) {
	const { daily, localSessionId } = useContext(DailyScopeContext);
	const isLocal = () => props.sessionId === localSessionId();

	useDailyEvent("local-audio-level", (event) => {
		if (!isLocal()) return;
		voiceClient.setSpeaking(props.sessionId, event.audioLevel > SPEAKING_LEVEL);
	});
	useDailyEvent("remote-participants-audio-level", (event) => {
		if (isLocal()) return;
		voiceClient.setSpeaking(
			props.sessionId,
			event.participantsAudioLevel[props.sessionId] > SPEAKING_LEVEL,
		);
	});

	createEffect(isLocal, (local) => {
		if (daily.isDestroyed()) return;

		if (local) {
			if (daily.isLocalAudioLevelObserverRunning()) return;
			try {
				void daily.startLocalAudioLevelObserver();
			} catch {
				// not supported in this browser
			}
			return;
		}

		if (daily.isRemoteParticipantsAudioLevelObserverRunning()) return;
		void daily.startRemoteParticipantsAudioLevelObserver();
	});

	onSettled(() => () => voiceClient.setSpeaking(props.sessionId, false));

	return null;
}

function RemoteAudio() {
	const { daily, sessionIds, localSessionId } = useContext(DailyScopeContext);
	const remoteSessionIds = createMemo(
		() => sessionIds().filter((sessionId) => sessionId !== localSessionId()),
		{ equals: isSameIds },
	);
	const [settings] = usePersistedState(voiceSettingsPersisted);
	const outputDeviceId = createMemo(() => settings().outputDeviceId);

	createEffect(outputDeviceId, (deviceId) => {
		voicePlayback.setDevice(deviceId);
	});

	return (
		<For each={remoteSessionIds()}>
			{(sessionId) => (
				<ParticipantAudio
					sessionId={sessionId}
					userId={Number(daily.participants()[sessionId]?.user_id)}
				/>
			)}
		</For>
	);
}

function ParticipantAudio(props: { sessionId: string; userId: number }) {
	const { daily } = useContext(DailyScopeContext);
	const snapshot = useVoiceSnapshot();
	const [settings] = usePersistedState(voiceSettingsPersisted);
	const [trackState, setTrackState] = createSignal<DailyTrackState | undefined>(
		() => daily.participants()[props.sessionId]?.tracks.audio,
	);
	const track = createMemo(() => trackState()?.persistentTrack);
	const subscribed = createMemo(() => trackState()?.subscribed ?? false);
	const volume = createMemo(
		() =>
			(snapshot().volumeByUserId.get(props.userId) ?? 1) *
			(settings().outputVolume / 100),
	);
	const deafened = createMemo(() => snapshot().call?.deafened ?? false);
	const isBoosted = createMemo(
		() => volume() > 1 && !deafened() && Boolean(track()),
	);
	const outputDeviceId = createMemo(() => settings().outputDeviceId);
	let audio!: HTMLAudioElement;
	let boost: PlaybackBoost | null = null;
	let latestVolume = 1;

	const followTrack = (participant: DailyParticipant) => {
		if (participant.session_id !== props.sessionId) return;
		setTrackState(() => participant.tracks.audio);
	};
	useDailyEvent("participant-joined", (event) =>
		followTrack(event.participant),
	);
	useDailyEvent("participant-updated", (event) =>
		followTrack(event.participant),
	);
	useDailyEvent("participant-left", (event) => {
		if (event.participant.session_id !== props.sessionId) return;
		audio.srcObject = null;
	});
	// releases the element fully so a later join starts clean, iOS Safari breaks otherwise
	useDailyEvent("left-meeting", () => {
		audio.pause();
		audio.srcObject = null;
	});

	createEffect(
		() => ({ volume: volume(), deafened: deafened(), isBoosted: isBoosted() }),
		(current) => {
			latestVolume = current.volume;
			// iOS ignores `volume` (lol), muting at least works everywhere
			audio.volume = Math.min(1, current.volume);
			audio.muted =
				current.volume === 0 || current.deafened || current.isBoosted;
			boost?.setGain(current.volume);
		},
	);

	createEffect(
		() => ({ isBoosted: isBoosted(), track: track() }),
		(current) => {
			if (!current.isBoosted || !current.track) return;

			const started = voicePlayback.boost(
				current.track,
				latestVolume,
				flagIfAutoplayBlocked,
			);
			boost = started;
			return () => {
				started.stop();
				boost = null;
			};
		},
	);

	createEffect(outputDeviceId, (deviceId) => {
		if (!canPickOutputDevice()) return;

		audio
			.setSinkId(deviceId === DEFAULT_DEVICE_ID ? "" : deviceId)
			.catch((error: unknown) => {
				logger.warn(
					"Playing the voice call on the picked device failed",
					error,
				);
			});
	});

	// Safari can skip `canplay` after a `srcObject` swap, `load()` makes it pick the new stream up
	createEffect(track, (persistentTrack) => {
		if (!persistentTrack) return;

		const handleLoadedMetadata = () => {
			audio.play().catch((error: DOMException) => {
				if (error.name === "NotAllowedError") {
					voiceClient.setAudioBlocked(true);
					voiceClient.flagError("AUTOPLAY_BLOCKED", error.message ?? null);
				}
			});
		};
		audio.addEventListener("loadedmetadata", handleLoadedMetadata);
		audio.srcObject = new MediaStream([persistentTrack]);
		audio.load();

		return () =>
			audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
	});

	onSettled(() => {
		audioElements.add(audio);
		return () => {
			audioElements.delete(audio);
		};
	});

	return (
		// biome-ignore lint/a11y/useMediaCaption: a voice call has no captions
		<audio
			ref={audio}
			autoplay
			data-session-id={props.sessionId}
			data-audio-type="audio"
			data-subscribed={String(subscribed())}
		/>
	);
}

function Telemetry() {
	let networkState = "unknown";

	useDailyEvent("network-quality-change", (event) => {
		networkState = event.networkState;
	});
	useDailyEvent("left-meeting", () => {
		networkState = "unknown";
	});

	onSettled(() => {
		const totals = { lowQualitySeconds: 0, talkSeconds: 0 };

		const tick = setInterval(() => {
			const call = voiceClient.getSnapshot().call;
			if (call?.status !== "CONNECTED") return;

			if (networkState === "bad" || networkState === "warning") {
				totals.lowQualitySeconds++;
			}
			if (call.micEnabled) totals.talkSeconds++;
			voiceClient.setSummary({ ...totals });
		}, TELEMETRY_TICK_MS);
		const flush = setInterval(
			() => voiceClient.flushSummary(),
			VOICE_TELEMETRY_INTERVAL_MS,
		);

		return () => {
			clearInterval(tick);
			clearInterval(flush);
		};
	});

	return null;
}

function Latency() {
	const { daily, isJoined } = useContext(DailyScopeContext);

	createEffect(isJoined, (joined) => {
		if (!joined) return;

		const poll = setInterval(async () => {
			try {
				const { stats } = await daily.getNetworkStats();
				const roundTripSeconds =
					"latest" in stats ? stats.latest.networkRoundTripTime : null;
				voiceClient.setLatency(
					roundTripSeconds === null
						? null
						: Math.round(roundTripSeconds * 1000),
				);
			} catch (error) {
				logger.warn("Reading the voice call network stats failed", error);
			}
		}, LATENCY_POLL_MS);

		return () => {
			clearInterval(poll);
			voiceClient.setLatency(null);
		};
	});

	return null;
}

/** A page the browser froze in the background can come back to a call Daily has ended without a word. */
function ResumeCheck() {
	const { daily } = useContext(DailyScopeContext);

	onSettled(() => {
		const check = () => {
			if (document.visibilityState !== "visible") return;
			if (voiceClient.getSnapshot().call?.status !== "CONNECTED") return;

			const meetingState = daily.meetingState();
			if (meetingState === "left-meeting" || meetingState === "error") {
				void voiceClient.reconnect(`call was ${meetingState} on resume`);
			}
		};

		document.addEventListener("visibilitychange", check);
		return () => document.removeEventListener("visibilitychange", check);
	});

	return null;
}

function ScreenWakeLock() {
	onSettled(() => {
		if (!("wakeLock" in navigator)) return;

		let sentinel: WakeLockSentinel | null = null;
		let released = false;

		const acquire = async () => {
			if (released || document.visibilityState !== "visible") return;
			try {
				sentinel = await navigator.wakeLock.request("screen");
			} catch (error) {
				logger.warn("Screen wake lock unavailable", error);
			}
		};

		void acquire();
		document.addEventListener("visibilitychange", acquire);

		return () => {
			released = true;
			document.removeEventListener("visibilitychange", acquire);
			void sentinel?.release().catch(() => {});
		};
	});

	return null;
}

/** Listens to the call's `event` while the component is mounted. */
function useDailyEvent<T extends DailyEvent>(
	event: T,
	handler: (event: DailyEventObject<T>) => void,
) {
	const { daily } = useContext(DailyScopeContext);

	onSettled(() => onDailyEvent(daily, event, handler));
}

function onDailyEvent<T extends DailyEvent>(
	daily: DailyCall,
	event: T,
	handler: (event: DailyEventObject<T>) => void,
) {
	daily.on(event, handler);
	return () => {
		daily.off(event, handler);
	};
}

function combineCleanups(cleanups: Array<() => void>) {
	return () => {
		for (const cleanup of cleanups) cleanup();
	};
}

function participantEntries(participants: DailyParticipantsObject) {
	return Object.values(participants).map((participant) => ({
		sessionId: participant.session_id,
		isLocal: participant.local,
	}));
}

function isSameIds(a: string[], b: string[]) {
	return a.length === b.length && a.every((id, index) => id === b[index]);
}

function participantsOf(daily: DailyCall): VoiceCallParticipant[] {
	const newestByUserId = new Map<number, VoiceCallParticipant>();
	const oldestFirst = R.sortBy(Object.values(daily.participants()), [
		(participant) =>
			participant.local
				? Number.POSITIVE_INFINITY
				: (participant.joined_at?.getTime() ?? 0),
		"asc",
	]);

	for (const participant of oldestFirst) {
		const userId = Number(participant.user_id);
		if (!Number.isInteger(userId)) continue;

		newestByUserId.set(userId, {
			userId,
			sessionId: participant.session_id,
			isLocal: participant.local,
			audioEnabled:
				participant.tracks.audio.state === "playable" ||
				participant.tracks.audio.state === "sendable",
			deafened: isSharedDeafened(participant.userData),
		});
	}

	return [...newestByUserId.values()];
}

function isSharedDeafened(userData: unknown) {
	return (
		typeof userData === "object" &&
		userData !== null &&
		"deafened" in userData &&
		userData.deafened === true
	);
}

async function ensureMic(
	callObject: DailyCall,
	{ mayAsk }: { mayAsk: boolean },
): Promise<boolean> {
	if (micCapture.isCapturing()) return true;

	if (pendingMic) {
		const hasMic = await pendingMic;
		if (hasMic || !mayAsk) return hasMic;
		return ensureMic(callObject, { mayAsk });
	}

	pendingMic = acquireMic(callObject, { mayAsk }).finally(() => {
		pendingMic = null;
	});
	return pendingMic;
}

async function acquireMic(
	callObject: DailyCall,
	{ mayAsk }: { mayAsk: boolean },
) {
	if (!mayAsk && !(await isMicPermissionGranted())) return false;

	const track = await startMicCapture();
	if (!track) return false;

	try {
		await callObject.setInputDevicesAsync({ audioSource: track });
		return true;
	} catch (error) {
		logger.error("Handing the microphone to the voice call failed", error);
		micCapture.stop();
		return false;
	}
}

async function isMicPermissionGranted() {
	try {
		const status = await navigator.permissions.query({
			name: "microphone" as PermissionName,
		});
		return status.state === "granted";
	} catch {
		return false;
	}
}

async function startMicCapture(): Promise<MediaStreamTrack | false> {
	try {
		return await micCapture.start(PersistedState.read(voiceSettingsPersisted), {
			gateAlwaysOpen:
				voiceClient.getSnapshot().call?.inputMode === "PUSH_TO_TALK",
		});
	} catch (error) {
		if (error instanceof MicCaptureError) {
			voiceClient.flagError(error.kind, error.message);
		} else {
			logger.error("Acquiring the microphone failed", error);
		}
		return false;
	}
}

async function teardownCallObject(callObject: DailyCall) {
	try {
		await callObject.leave();
	} finally {
		await callObject.destroy();
	}
}

function flagIfAutoplayBlocked(error: unknown) {
	if (error instanceof DOMException && error.name === "NotAllowedError") {
		voiceClient.setAudioBlocked(true);
	}
}
