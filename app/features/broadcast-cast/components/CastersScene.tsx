import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	Match,
	Show,
	Switch,
	useContext,
} from "solid-js";
import { Video } from "~/components/icons/lucide";
import { BroadcastClipsContext } from "~/features/broadcast/broadcast-clips-context";
import { BROADCAST_CANVAS } from "~/features/broadcast/broadcast-constants";
import type {
	BroadcastAudioFeed,
	BroadcastView,
} from "~/features/broadcast/broadcast-types";
import { combineStyles } from "~/features/broadcast/broadcast-utils";
import type { BroadcastSceneLayer } from "~/features/broadcast/components/BroadcastOverlay";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	BroadcastCaster,
	CastBroadcastState,
} from "../broadcast-cast-types";
import {
	pronounsLabel,
	scenePart,
	vdoNinjaEmbedUrl,
} from "../broadcast-cast-utils";
import * as VdoNinjaMessage from "../core/VdoNinjaMessage";
import layout from "./CastersScene.layout.module.css";
import look from "./CastersScene.module.css";
import { Matchup } from "./Matchup";
import { NowPlaying } from "./NowPlaying";
import { SceneBackdrop } from "./SceneBackdrop";

const styles = combineStyles(look, layout);

const part = scenePart("casters");
const camerasPart = scenePart("cameras");

/** Loudness (as VDO.ninja reports it) a caster is speaking at, the level its own active speaker detection goes by. */
const SPEAKING_LOUDNESS = 10;
/** Loudness over {@link SPEAKING_LOUDNESS} the speaking ring is at its biggest. */
const SPEAKING_LOUDNESS_RANGE = 40;
/** How long a caster still counts as speaking after the last loud read, so the ring doesn't flicker between words. */
const SPEAKING_HOLD_MS = 400;
/** How often the program reports the casters' feeds to the dashboards, their loudest read in between. */
const FEED_REPORT_INTERVAL_MS = 150;
/** How often the embed is asked whether the caster's stream is connected, on top of it telling as it (dis)connects. */
const CONNECTION_POLL_INTERVAL_MS = 2_000;

/** Frames when no casters are named, the usual duo. */
const DEFAULT_FRAME_COUNT = 2;

/** Where the camera frames are by how many casters there are, on the 1920×1080 canvas. */
const FRAME_LAYOUTS: Record<number, Frame[]> = {
	1: [{ x: 400, y: 200, w: 1120 }],
	2: [
		{ x: 120, y: 220, w: 820 },
		{ x: 980, y: 220, w: 820 },
	],
	3: [
		{ x: 80, y: 260, w: 560 },
		{ x: 680, y: 260, w: 560 },
		{ x: 1280, y: 260, w: 560 },
	],
};

interface Frame {
	x: number;
	y: number;
	w: number;
}

/**
 * Full screen with see-through 16:9 frames for the casters' cameras, their names under them, and what music is playing
 * low in the left corner. What a named caster's frame shows comes from {@link CasterCameras} under the scene, the
 * frames of no one named are left to OBS sources under the overlay.
 */
export function CastersScene(props: {
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const { t } = useTranslation(["broadcast"]);
	const frames = () => framesOf(props.state.casters);

	return (
		<div class={styles.casters}>
			<div class={styles.backdrop} style={cutOut(frames())}>
				<SceneBackdrop />
			</div>
			<header class={styles.header} {...part("header")}>
				<div class={styles.eyebrow} {...part("tournament-name")}>
					{props.state.tournament.name}
				</div>
				<h1 class={styles.title} {...part("title")}>
					{t("broadcast:overlay.title.casters")}
				</h1>
			</header>
			<For each={frames()} keyed={false}>
				{(frame, i) => (
					<div
						class={styles.frame}
						style={
							{
								...frameStyle(frame()),
								"--i": String(i),
							} as JSX.CSSProperties
						}
						{...part("camera")}
					>
						<Show when={props.state.casters[i]}>
							{(caster) => (
								<div class={styles.name} {...part("caster-name")}>
									<span class={styles.nameText}>{caster().name}</span>
									<CasterDetails caster={caster()} />
								</div>
							)}
						</Show>
					</div>
				)}
			</For>
			<Show when={frames().length > 1 ? props.state.match : null}>
				{(match) => (
					<div class={styles.matchup}>
						<Matchup match={match()} view={props.view} state={props.state} />
					</div>
				)}
			</Show>
			<NowPlaying state={props.state} class={styles.nowPlaying} />
		</div>
	);
}

/** The caster's pronouns and user page URL next to their name, taking turns in the same spot when they have both. */
function CasterDetails(props: { caster: BroadcastCaster }) {
	return (
		<Show when={props.caster.pronouns || props.caster.customUrl}>
			<span
				class={styles.details}
				data-alternating={
					(props.caster.pronouns && props.caster.customUrl) || undefined
				}
			>
				<Show when={props.caster.pronouns}>
					{(pronouns) => (
						<span class={styles.pronouns} {...part("caster-pronouns")}>
							{pronounsLabel(pronouns())}
						</span>
					)}
				</Show>
				<Show when={props.caster.customUrl}>
					{(customUrl) => (
						<span class={styles.url} {...part("caster-url")}>
							{`/u/${customUrl()}`}
						</span>
					)}
				</Show>
			</span>
		</Show>
	);
}

/**
 * What shows through the casters scene's frames, under the scenes: each caster's VDO.ninja camera, or their avatar
 * lighting up as they speak when they're audio only or have no VDO.ninja link. Mounted on every scene so the casters
 * stay connected and are heard all show long, only seen while the casters scene is. Outside OBS (the dashboard's
 * previews, the designer) nothing connects nor plays sound: a placeholder stands in for each camera. In OBS how
 * loud each caster is and whether they're connected goes to the dashboards' mixer.
 */
export function CasterCameras(props: {
	state: CastBroadcastState;
	view: BroadcastView;
	layers: BroadcastSceneLayer<CastBroadcastState>[];
}) {
	const frames = () => framesOf(props.state.casters);
	const feeds = useFeedReports(() => props.state.casters);
	const castersLayer = () =>
		props.layers.find((layer) => layer.state[props.view].scene === "casters");

	return (
		<div
			class={styles.cameras}
			data-transition={castersLayer()?.transition}
			data-hidden={castersLayer() ? undefined : "true"}
			aria-hidden={castersLayer() ? undefined : "true"}
		>
			{/* by id, so the handlers the embeds call from their effects read nothing reactive */}
			<For each={props.state.casters.map((caster) => caster.userId)}>
				{(userId, i) => (
					<Show when={frames()[i()]}>
						{(frame) => (
							<div
								class={styles.camera}
								style={frameStyle(frame())}
								{...camerasPart("caster-camera")}
							>
								<CasterFeed
									caster={props.state.casters[i()]}
									isCasterMuted={props.state.settings.areCastersMuted}
									onLoudness={(loudness) =>
										feeds.hearLoudness(userId, loudness)
									}
									onConnection={(isConnected) =>
										feeds.hearConnection(userId, isConnected)
									}
								/>
							</div>
						)}
					</Show>
				)}
			</For>
		</div>
	);
}

/**
 * Reports what the program hears of each caster with a VDO.ninja link to the dashboards a few times a second: their
 * loudest read since the last report and whether their stream is connected. The previews and the designer, which
 * connect to no one, report nothing.
 */
function useFeedReports(casters: () => BroadcastCaster[]) {
	const clips = useContext(BroadcastClipsContext);
	const heard = new Map<number, { isConnected: boolean; loudness: number }>();

	createEffect(
		() => clips.isMuted,
		(isMuted) => {
			if (isMuted) return;

			const interval = setInterval(() => {
				const feeds: BroadcastAudioFeed[] = [];
				for (const caster of casters()) {
					if (!caster.vdoNinjaUrl) continue;

					const heardCaster = heard.get(caster.userId);
					feeds.push({
						id: caster.userId,
						isConnected: heardCaster?.isConnected ?? false,
						loudness: heardCaster?.loudness ?? 0,
					});
					if (heardCaster) heardCaster.loudness = 0;
				}
				clips.reportFeeds(feeds);
			}, FEED_REPORT_INTERVAL_MS);

			return () => clearInterval(interval);
		},
	);

	const heardOf = (userId: number) => {
		let caster = heard.get(userId);
		if (!caster) {
			caster = { isConnected: false, loudness: 0 };
			heard.set(userId, caster);
		}

		return caster;
	};

	return {
		hearLoudness(userId: number, loudness: number) {
			const caster = heardOf(userId);
			caster.loudness = Math.max(caster.loudness, loudness);
		},
		hearConnection(userId: number, isConnected: boolean) {
			heardOf(userId).isConnected = isConnected;
		},
	};
}

function CasterFeed(props: {
	caster: BroadcastCaster;
	isCasterMuted: boolean;
	onLoudness: (loudness: number) => void;
	onConnection: (isConnected: boolean) => void;
}) {
	const clips = useContext(BroadcastClipsContext);
	const [isSpeaking, setIsSpeaking] = createSignal(false);
	let ring: HTMLDivElement | undefined;
	const volume = () => (props.isCasterMuted ? 0 : props.caster.volume);
	let quietTimeout: ReturnType<typeof setTimeout> | null = null;

	const ringLoudness = (loudness: number) => {
		ring?.style.setProperty("--caster-level", String(speakingLevel(loudness)));
		if (loudness < SPEAKING_LOUDNESS) return;

		setIsSpeaking(true);
		if (quietTimeout) clearTimeout(quietTimeout);
		quietTimeout = setTimeout(() => setIsSpeaking(false), SPEAKING_HOLD_MS);
	};

	return (
		<Switch
			fallback={
				<>
					<Show when={clips.isMuted ? null : props.caster.vdoNinjaUrl} keyed>
						{(vdoNinjaUrl) => (
							<VdoNinjaEmbed
								caster={props.caster}
								volume={volume()}
								vdoNinjaUrl={vdoNinjaUrl}
								isAudioOnly
								onLoudness={(loudness) => {
									ringLoudness(props.isCasterMuted ? 0 : loudness);
									props.onLoudness(loudness);
								}}
								onConnection={(isConnected) => props.onConnection(isConnected)}
							/>
						)}
					</Show>
					<CasterAvatar
						caster={props.caster}
						isSpeaking={isSpeaking()}
						ringRef={(element) => {
							ring = element;
						}}
					/>
				</>
			}
		>
			<Match when={!props.caster.vdoNinjaUrl}>
				<CasterAvatar caster={props.caster} isSpeaking={false} />
			</Match>
			<Match when={!props.caster.isAudioOnly}>
				<Show
					when={clips.isMuted ? null : props.caster.vdoNinjaUrl}
					keyed
					fallback={<CameraPlaceholder caster={props.caster} />}
				>
					{(vdoNinjaUrl) => (
						<VdoNinjaEmbed
							caster={props.caster}
							volume={volume()}
							vdoNinjaUrl={vdoNinjaUrl}
							isAudioOnly={false}
							onLoudness={(loudness) => props.onLoudness(loudness)}
							onConnection={(isConnected) => props.onConnection(isConnected)}
						/>
					)}
				</Show>
			</Match>
		</Switch>
	);
}

/**
 * The caster's VDO.ninja view link playing in the frame (only their sound when audio only), telling how loud they are
 * and whether their stream is connected.
 */
function VdoNinjaEmbed(props: {
	caster: BroadcastCaster;
	/** 0-100, `0` while the casters are muted. */
	volume: number;
	vdoNinjaUrl: string;
	isAudioOnly: boolean;
	onLoudness: (loudness: number) => void;
	onConnection: (isConnected: boolean) => void;
}) {
	let iframe: HTMLIFrameElement | undefined;
	// a new src would connect again, so later volume changes are posted to it instead
	const src = createMemo(
		(previous: string | undefined) =>
			previous ??
			vdoNinjaEmbedUrl({
				url: props.vdoNinjaUrl,
				volume: props.volume,
				isAudioOnly: props.isAudioOnly,
			}),
	);
	const embedOrigin = () => new URL(src()).origin;

	createEffect(
		() => ({ volume: props.volume, origin: embedOrigin() }),
		({ volume, origin }) => {
			iframe?.contentWindow?.postMessage({ volume: volume / 100 }, origin);
		},
	);

	createEffect(
		() => ({
			origin: embedOrigin(),
			onLoudness: props.onLoudness,
			onConnection: props.onConnection,
		}),
		({ origin, onLoudness, onConnection }) => {
			onConnection(false);

			const onMessage = (event: MessageEvent) => {
				if (event.source !== iframe?.contentWindow) return;

				const message = VdoNinjaMessage.parse(event.data);
				if (message?.type === "loudness") {
					onLoudness(message.loudness);
				} else if (message?.type === "connection") {
					onConnection(message.isConnected);
				}
			};
			// it tells as the stream (dis)connects, asked too so a missed message doesn't stick
			const poll = setInterval(
				() =>
					iframe?.contentWindow?.postMessage({ getStreamIDs: true }, origin),
				CONNECTION_POLL_INTERVAL_MS,
			);

			window.addEventListener("message", onMessage);
			return () => {
				window.removeEventListener("message", onMessage);
				clearInterval(poll);
			};
		},
	);

	return (
		<iframe
			ref={iframe}
			src={src()}
			title={props.caster.name}
			class={styles.cameraVideo}
			allow="autoplay"
			// VDO.ninja's page runs its own scripts on its own origin to connect, nothing more
			sandbox="allow-scripts allow-same-origin"
			onLoad={() => {
				const page = iframe?.contentWindow;
				page?.postMessage({ getLoudness: true }, embedOrigin());
				// it may have changed (e.g. the casters been muted) while the page was still loading
				page?.postMessage({ volume: props.volume / 100 }, embedOrigin());
			}}
		/>
	);
}

function CasterAvatar(props: {
	caster: BroadcastCaster;
	isSpeaking: boolean;
	ringRef?: (element: HTMLDivElement) => void;
}) {
	return (
		<div
			class={styles.audio}
			data-speaking={props.isSpeaking ? "true" : undefined}
			{...camerasPart("caster-audio")}
		>
			<div
				ref={(element) => props.ringRef?.(element)}
				class={styles.speakingRing}
				{...camerasPart("caster-speaking-ring")}
			/>
			<Show
				when={props.caster.avatarUrl}
				fallback={
					<div class={styles.avatar} {...camerasPart("caster-avatar")}>
						{props.caster.name.slice(0, 1).toUpperCase()}
					</div>
				}
			>
				{(avatarUrl) => (
					<img
						class={styles.avatar}
						src={avatarUrl()}
						alt=""
						{...camerasPart("caster-avatar")}
					/>
				)}
			</Show>
		</div>
	);
}

function CameraPlaceholder(props: { caster: BroadcastCaster }) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<div
			class={styles.cameraPlaceholder}
			{...camerasPart("caster-camera-placeholder")}
		>
			<Video class={styles.cameraPlaceholderIcon} />
			<span class={styles.cameraPlaceholderLabel}>
				{t("broadcast:overlay.cameraPlaceholder", { name: props.caster.name })}
			</span>
		</div>
	);
}

/** 0-1, how far over speaking the loudness VDO.ninja reports is, what the speaking ring grows by. */
function speakingLevel(loudness: number) {
	return R.clamp((loudness - SPEAKING_LOUDNESS) / SPEAKING_LOUDNESS_RANGE, {
		min: 0,
		max: 1,
	});
}

function framesOf(casters: BroadcastCaster[]) {
	return FRAME_LAYOUTS[casters.length] ?? FRAME_LAYOUTS[DEFAULT_FRAME_COUNT];
}

function frameHeight(frame: Frame) {
	return Math.round((frame.w * 9) / 16);
}

function frameStyle(frame: Frame): JSX.CSSProperties {
	return {
		left: `${frame.x}px`,
		top: `${frame.y}px`,
		width: `${frame.w}px`,
		height: `${frameHeight(frame)}px`,
	};
}

/** Cuts the frames out of the backdrop, so the cameras under the overlay show through them. */
function cutOut(frames: Frame[]): JSX.CSSProperties {
	const holes = frames
		.map(
			(frame) =>
				`M${frame.x} ${frame.y}h${frame.w}v${frameHeight(frame)}h${-frame.w}Z`,
		)
		.join("");

	return {
		"clip-path": `path(evenodd, "M0 0H${BROADCAST_CANVAS.width}V${BROADCAST_CANVAS.height}H0Z${holes}")`,
	};
}
