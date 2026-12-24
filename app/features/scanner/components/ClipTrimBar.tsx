/**
 * Trim controls in the style of macOS Preview: a filmstrip of the clip with
 * a yellow frame whose handles set the start and end, a playhead, and
 * playback that stays inside the frame. Drives the dialog's video element.
 */

import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { type Accessor, createEffect, createSignal } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { toastQueue } from "~/components/elements/Toast";
import { Download, Pause, Play } from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { logger } from "~/utils/logger";
import styles from "./ClipTrimBar.module.css";

const FILMSTRIP_FRAMES = 16;
const FILMSTRIP_FRAME_HEIGHT = 96;
const MIN_TRIM_SECONDS = 0.5;
const KEYBOARD_STEP_SECONDS = 0.1;
const KEYBOARD_BIG_STEP_SECONDS = 1;
/** playback this close to the end counts as at the end, so play restarts from the start */
const END_EPSILON_SECONDS = 0.05;

type TrimRange = { start: number; end: number };
type DragTarget = "start" | "end" | "playhead";
type HandlePointerEvent = PointerEvent & { currentTarget: HTMLElement };

export function ClipTrimBar(props: {
	videoRef: () => HTMLVideoElement | undefined;
	blob: Blob;
	/** the video's duration in seconds */
	duration: number;
	onCancel: () => void;
	onDownload: (range: TrimRange) => Promise<void>;
	isDownloadDisabled?: boolean;
	/** more controls on the actions row, before Cancel */
	children?: JSX.Element;
}) {
	const [range, setRange] = createSeededSignal<TrimRange>(() => ({
		start: 0,
		end: props.duration,
	}));
	const [currentTime, setCurrentTime] = createSignal(0);
	const [playing, setPlaying] = createSignal(false);
	const [dragging, setDragging] = createSignal<DragTarget | null>(null);
	const [downloading, setDownloading] = createSignal(false);
	let track: HTMLDivElement | undefined;
	const frames = useFilmstrip(() => props.blob);
	usePlaybackWithin(
		() => props.videoRef(),
		() => range().end,
		setCurrentTime,
		setPlaying,
	);

	const percent = (t: number) => `${(t / props.duration) * 100}%`;

	const seek = (t: number) => {
		const video = props.videoRef();
		if (!video) return;
		video.currentTime = t;
		setCurrentTime(t);
	};

	const moveHandle = (handle: "start" | "end", t: number) => {
		const current = range();
		const next =
			handle === "start"
				? {
						...current,
						start: R.clamp(t, {
							min: 0,
							max: current.end - MIN_TRIM_SECONDS,
						}),
					}
				: {
						...current,
						end: R.clamp(t, {
							min: current.start + MIN_TRIM_SECONDS,
							max: props.duration,
						}),
					};
		setRange(next);
		seek(next[handle]);
	};

	const moveTo = (target: DragTarget, clientX: number) => {
		if (!track) return;
		const rect = track.getBoundingClientRect();
		const t = ((clientX - rect.left) / rect.width) * props.duration;
		if (target === "playhead") {
			seek(R.clamp(t, { min: range().start, max: range().end }));
		} else moveHandle(target, t);
	};

	const startDrag = (target: DragTarget) => (event: HandlePointerEvent) => {
		if (event.button !== 0) return;
		event.preventDefault();
		event.stopPropagation();
		event.currentTarget.setPointerCapture(event.pointerId);
		props.videoRef()?.pause();
		setDragging(target);
		if (target === "playhead") moveTo(target, event.clientX);
	};

	// a captured handle's pointer events bubble up to the track
	const drag = (event: PointerEvent) => {
		const target = dragging();
		if (target) moveTo(target, event.clientX);
	};

	const endDrag = () => setDragging(null);

	const handleKeyDown = (handle: "start" | "end") => (event: KeyboardEvent) => {
		if (event.key === " ") {
			event.preventDefault();
			togglePlay();
			return;
		}
		const direction =
			event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
		if (direction === 0) return;
		event.preventDefault();
		props.videoRef()?.pause();
		const step = event.shiftKey
			? KEYBOARD_BIG_STEP_SECONDS
			: KEYBOARD_STEP_SECONDS;
		moveHandle(handle, range()[handle] + direction * step);
	};

	const togglePlay = () => {
		const video = props.videoRef();
		if (!video) return;
		if (!video.paused) {
			video.pause();
			return;
		}
		if (
			video.currentTime < range().start ||
			video.currentTime >= range().end - END_EPSILON_SECONDS
		) {
			seek(range().start);
		}
		void video.play();
	};

	const download = async () => {
		setDownloading(true);
		try {
			await props.onDownload(range());
		} catch (error) {
			logger.error("Trimming the clip failed", error);
			toastQueue.add({
				message: `Couldn't trim the clip: ${error instanceof Error ? error.message : error}`,
				variant: "error",
			});
		} finally {
			setDownloading(false);
		}
	};

	return (
		<div class={styles.bar}>
			<div class={styles.row}>
				<SendouButton
					variant="minimal"
					shape="circle"
					icon={playing() ? <Pause /> : <Play />}
					aria-label={playing() ? "Pause" : "Play"}
					onClick={togglePlay}
				/>
				<div class={styles.frame}>
					<div
						ref={track}
						class={styles.track}
						onPointerDown={startDrag("playhead")}
						onPointerMove={drag}
						onPointerUp={endDrag}
						onPointerCancel={endDrag}
					>
						<div class={styles.filmstrip}>
							{Array.from({ length: FILMSTRIP_FRAMES }, (_, i) => (
								<span
									class={styles.filmFrame}
									style={
										frames()[i]
											? { "background-image": `url(${frames()[i]})` }
											: undefined
									}
								/>
							))}
						</div>
						<span
							class={styles.dim}
							data-side="start"
							style={{ width: percent(range().start) }}
						/>
						<span
							class={styles.dim}
							data-side="end"
							style={{ width: percent(props.duration - range().end) }}
						/>
						<div
							class={styles.selection}
							style={{
								left: percent(range().start),
								width: percent(range().end - range().start),
							}}
						>
							<TrimHandle
								side="start"
								time={range().start}
								duration={props.duration}
								isDragging={dragging() === "start"}
								onPointerDown={startDrag("start")}
								onKeyDown={handleKeyDown("start")}
							/>
							<TrimHandle
								side="end"
								time={range().end}
								duration={props.duration}
								isDragging={dragging() === "end"}
								onPointerDown={startDrag("end")}
								onKeyDown={handleKeyDown("end")}
							/>
						</div>
						<span
							class={styles.playhead}
							style={{
								left: percent(
									R.clamp(currentTime(), { min: 0, max: props.duration }),
								),
							}}
							aria-hidden="true"
						/>
					</div>
				</div>
			</div>
			<div class={styles.actions}>
				<span class={styles.length}>
					{formatPreciseTime(range().end - range().start)}
				</span>
				{props.children}
				<SendouButton variant="outlined" size="small" onClick={props.onCancel}>
					Cancel
				</SendouButton>
				<SendouButton
					size="small"
					icon={<Download />}
					isPending={downloading()}
					isDisabled={props.isDownloadDisabled ?? false}
					onClick={() => void download()}
				>
					Download
				</SendouButton>
			</div>
		</div>
	);
}

function TrimHandle(props: {
	side: "start" | "end";
	time: number;
	duration: number;
	isDragging: boolean;
	onPointerDown: (event: HandlePointerEvent) => void;
	onKeyDown: (event: KeyboardEvent) => void;
}) {
	return (
		// biome-ignore lint/a11y/useFocusableInteractive: tabindex is set, the rule reads only React's tabIndex
		<span
			role="slider"
			tabindex={0}
			aria-label={props.side === "start" ? "Trim start" : "Trim end"}
			aria-valuemin={0}
			aria-valuemax={props.duration}
			aria-valuenow={props.time}
			aria-valuetext={formatPreciseTime(props.time)}
			aria-orientation="horizontal"
			class={styles.handle}
			data-side={props.side}
			onPointerDown={(event) => props.onPointerDown(event)}
			onKeyDown={(event) => props.onKeyDown(event)}
		>
			{props.isDragging ? (
				<span class={styles.handleTime}>{formatPreciseTime(props.time)}</span>
			) : null}
		</span>
	);
}

/** Filmstrip frames of the clip, empty until decoded. */
function useFilmstrip(blob: Accessor<Blob>): Accessor<string[]> {
	const [frames, setFrames] = createSignal<string[]>([]);
	createEffect(blob, (currentBlob) => {
		let stale = false;
		void import("../capture/video-tools")
			.then(({ clipFilmstrip }) =>
				clipFilmstrip(currentBlob, {
					count: FILMSTRIP_FRAMES,
					height: FILMSTRIP_FRAME_HEIGHT,
				}),
			)
			.then(
				(next) => {
					if (!stale) setFrames(next);
				},
				() => {},
			);
		return () => {
			stale = true;
		};
	});
	return frames;
}

/**
 * Pauses the video when trimming starts, follows its position every frame
 * while it plays and stops it at `end`.
 */
function usePlaybackWithin(
	videoRef: () => HTMLVideoElement | undefined,
	end: Accessor<number>,
	onTime: (t: number) => void,
	onPlaying: (playing: boolean) => void,
) {
	createEffect(
		() => ({ video: videoRef(), end: end() }),
		({ video, end: currentEnd }) => {
			if (!video) return;

			let frame: number | null = null;
			const follow = () => {
				frame = null;
				if (video.paused) return;
				if (video.currentTime >= currentEnd) {
					video.pause();
					video.currentTime = currentEnd;
					onTime(currentEnd);
					return;
				}
				onTime(video.currentTime);
				frame = requestAnimationFrame(follow);
			};
			const onPlay = () => {
				onPlaying(true);
				if (frame === null) follow();
			};
			const onPause = () => {
				onPlaying(false);
				onTime(video.currentTime);
			};
			const onSeeked = () => onTime(video.currentTime);

			video.addEventListener("play", onPlay);
			video.addEventListener("pause", onPause);
			// a new source (the clip without music) starts over paused
			video.addEventListener("emptied", onPause);
			video.addEventListener("seeked", onSeeked);
			if (!video.paused) follow();
			return () => {
				video.removeEventListener("play", onPlay);
				video.removeEventListener("pause", onPause);
				video.removeEventListener("emptied", onPause);
				video.removeEventListener("seeked", onSeeked);
				if (frame !== null) cancelAnimationFrame(frame);
			};
		},
	);

	createEffect(videoRef, (video) => {
		if (!video) return;
		video.pause();
		onTime(video.currentTime);
	});
}

/** m:ss.s ("0:05.4", "1:02.0") */
function formatPreciseTime(t: number): string {
	const tenths = Math.max(0, Math.round(t * 10));
	const m = Math.floor(tenths / 600);
	const s = (tenths % 600) / 10;
	return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}
