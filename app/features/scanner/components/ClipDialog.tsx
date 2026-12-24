/**
 * Plays a clip off its stored blob, with a mute music switch, download, trim
 * (pick a range, then download) and delete beside it and back/forward
 * buttons stepping through the list it was opened from.
 */
import {
	type Accessor,
	createEffect,
	createSignal,
	Match,
	Show,
	Switch,
} from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { Spinner } from "~/components/elements/Spinner";
import { SendouSwitch } from "~/components/elements/Switch";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	ChevronLeft,
	ChevronRight,
	Download,
	Scissors,
	Trash2,
} from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { downloadBlob } from "~/utils/download";
import { formatDuration } from "~/utils/duration";
import { muteClipMusic } from "../capture/clip-music";
import { clipTitle, modeLabel, stageLabel } from "../core/labels";
import { deleteClip, loadClipBlob, type ScannerClip } from "../store/clips";
import styles from "./ClipDialog.module.css";
import { ClipTrimBar } from "./ClipTrimBar";
import { ClipVideo } from "./ClipVideo";
import { clipFileName, refreshClips } from "./clips-feed";

export function ClipDialog(props: {
	clip: ScannerClip;
	/** the list back/forward step through, in the order it is shown */
	clips: readonly ScannerClip[];
	onPlay: (clip: ScannerClip) => void;
	onClose: () => void;
	/** opens with the trim bar shown */
	startTrimming?: boolean;
}) {
	const loaded = useClipBlob(() => props.clip.id);
	let video: HTMLVideoElement | undefined;
	const [media, setMedia] = createSignal<{
		clipId: number;
		duration: number;
	} | null>(null);
	const duration = () => {
		const current = media();
		return current?.clipId === props.clip.id ? current.duration : null;
	};
	const [trimmingClipId, setTrimmingClipId] = createSeededSignal<number | null>(
		() => (props.startTrimming ? props.clip.id : null),
	);
	const trimming = () => trimmingClipId() === props.clip.id;
	const [musicState, setMusicState] = createSignal<MusicState | null>(null);
	const music = () => {
		const current = musicState();
		return current?.clipId === props.clip.id ? current : null;
	};
	const musicFreeUrl = useObjectUrl(() => {
		const current = music();
		return current?.status === "removed" ? current.blob : null;
	});
	const playMusicFree = () => Boolean(music()?.isMuted && musicFreeUrl());
	const url = () => (playMusicFree() ? musicFreeUrl() : loaded()?.url) ?? null;
	const [resume, setResume] = createSignal<{
		clipId: number;
		at: number;
	} | null>(null);
	createEffect(
		() => props.clip.id,
		() => {
			setResume(null);
		},
		{ defer: true },
	);
	const rememberPosition = (clipId: number) =>
		setResume({ clipId, at: video?.currentTime ?? 0 });

	const setMusicMuted = (isMuted: boolean) => {
		rememberPosition(props.clip.id);
		const current = music();
		if (!isMuted || current?.status === "removed") {
			setMusicState(current ? { ...current, isMuted } : null);
			return;
		}
		const currentLoaded = loaded();
		if (!currentLoaded) return;
		const clipId = props.clip.id;
		setMusicState({ clipId, isMuted: true, status: "removing" });
		const settle = (outcome: MusicState) => {
			rememberPosition(clipId);
			setMusicState((latest) =>
				latest?.clipId === clipId
					? { ...outcome, isMuted: latest.isMuted && outcome.isMuted }
					: latest,
			);
		};
		muteClipMusic(currentLoaded.blob).then(
			(result) =>
				settle(
					result.kind === "removed"
						? { clipId, isMuted: true, status: "removed", ...result }
						: { clipId, isMuted: false, status: "no-music" },
				),
			() => settle({ clipId, isMuted: false, status: "failed" }),
		);
	};
	const index = () =>
		props.clips.findIndex((other) => other.id === props.clip.id);
	const previous = () => (index() > 0 ? props.clips[index() - 1] : undefined);
	const next = () => (index() !== -1 ? props.clips[index() + 1] : undefined);
	const musicToggle = () => (
		<span class={styles.music}>
			<SendouSwitch
				size="small"
				isSelected={Boolean(music()?.isMuted)}
				isDisabled={!props.clip.hasAudio}
				onChange={setMusicMuted}
			>
				Mute music
			</SendouSwitch>
			<MusicStatus music={music()} />
		</span>
	);
	const where = () =>
		[modeLabel(props.clip.mode), stageLabel(props.clip.stage)]
			.filter(Boolean)
			.join(" · ");
	const sourceBlob = () => {
		const current = music();
		return playMusicFree() && current?.status === "removed"
			? current.blob
			: loaded()?.blob;
	};

	return (
		<SendouDialog
			isDismissable
			onClose={props.onClose}
			class={styles.dialog}
			heading={`${clipTitle(props.clip)}${where() ? ` · ${where()}` : ""}`}
		>
			<div class={styles.body}>
				<Show when={url()} fallback={<div class={styles.video} />}>
					{(src) => (
						<ClipVideo
							ref={(element) => {
								video = element;
							}}
							class={styles.video}
							src={src()}
							controls={!trimming()}
							autoPlay={!trimming()}
							startAt={
								resume()?.clipId === props.clip.id ? resume()?.at : undefined
							}
							onDurationChange={(loadedDuration) =>
								setMedia({ clipId: props.clip.id, duration: loadedDuration })
							}
						/>
					)}
				</Show>
				{trimming() ? (
					<Show
						when={(() => {
							const current = loaded();
							const currentDuration = duration();
							return current && currentDuration !== null
								? { blob: current.blob, duration: currentDuration }
								: null;
						})()}
					>
						{(trim) => (
							<ClipTrimBar
								videoRef={() => video}
								blob={trim().blob}
								duration={trim().duration}
								isDownloadDisabled={Boolean(
									music()?.isMuted && music()?.status === "removing",
								)}
								onCancel={() => setTrimmingClipId(null)}
								onDownload={async (range) => {
									const source = sourceBlob() ?? trim().blob;
									const { trimClip } = await import("../capture/video-tools");
									const trimmed = await trimClip(source, range);
									downloadBlob(
										clipFileName(props.clip).replace(
											/\.mp4$/,
											playMusicFree()
												? "-trimmed-no-music.mp4"
												: "-trimmed.mp4",
										),
										trimmed,
									);
								}}
							>
								{musicToggle()}
							</ClipTrimBar>
						)}
					</Show>
				) : (
					<div class={styles.actions}>
						{index() !== -1 && props.clips.length > 1 ? (
							<span class={styles.nav}>
								<SendouButton
									variant="minimal"
									size="small"
									shape="circle"
									icon={<ChevronLeft />}
									aria-label="Previous clip"
									isDisabled={!previous()}
									onClick={() => {
										const target = previous();
										if (target) props.onPlay(target);
									}}
								/>
								<span class={styles.position}>
									{index() + 1} / {props.clips.length}
								</span>
								<SendouButton
									variant="minimal"
									size="small"
									shape="circle"
									icon={<ChevronRight />}
									aria-label="Next clip"
									isDisabled={!next()}
									onClick={() => {
										const target = next();
										if (target) props.onPlay(target);
									}}
								/>
							</span>
						) : null}
						<span class={styles.meta}>
							{formatDuration(props.clip.end - props.clip.start)}
							{props.clip.hasAudio ? null : " · no audio"}
						</span>
						{musicToggle()}
						<Show when={url()}>
							{(href) => (
								<LinkButton
									to={href()}
									isExternal
									size="small"
									variant="outlined"
									icon={<Download />}
									onClick={(e) => {
										// a plain anchor with `download` saves instead of navigating
										e.preventDefault();
										const blob = sourceBlob();
										if (!blob) return;
										downloadBlob(
											playMusicFree()
												? clipFileName(props.clip).replace(
														/\.mp4$/,
														"-no-music.mp4",
													)
												: clipFileName(props.clip),
											blob,
										);
									}}
								>
									Download
								</LinkButton>
							)}
						</Show>
						{url() && duration() !== null ? (
							<SendouButton
								variant="outlined"
								size="small"
								icon={<Scissors />}
								onClick={() => setTrimmingClipId(props.clip.id)}
							>
								Trim
							</SendouButton>
						) : null}
						<FormWithConfirm
							dialogHeading="Delete this clip?"
							onConfirm={() => {
								const neighbor = next() ?? previous();
								void deleteClip(props.clip.id).then(() => {
									void refreshClips();
									if (neighbor) props.onPlay(neighbor);
									else props.onClose();
								});
							}}
						>
							<SendouButton
								variant="destructive"
								size="small"
								icon={<Trash2 />}
							>
								Delete
							</SendouButton>
						</FormWithConfirm>
					</div>
				)}
			</div>
		</SendouDialog>
	);
}

type MusicState = { clipId: number; isMuted: boolean } & (
	| { status: "removing" }
	| { status: "removed"; blob: Blob; titles: string[] }
	| { status: "no-music" }
	| { status: "failed" }
);

function MusicStatus(props: { music: MusicState | null }) {
	const removedTitles = () =>
		props.music?.status === "removed" && props.music.isMuted
			? props.music.titles.join(", ")
			: null;
	return (
		<Switch>
			<Match when={props.music?.status === "removing"}>
				<span class={styles.musicNote}>
					<Spinner class={styles.musicSpinner} />
					Removing music…
				</span>
			</Match>
			<Match when={removedTitles()}>
				{(titles) => (
					<span class={styles.musicNote} title={titles()}>
						{titles()}
					</span>
				)}
			</Match>
			<Match when={props.music?.status === "no-music"}>
				<span class={styles.musicNote}>No known music in this clip</span>
			</Match>
			<Match when={props.music?.status === "failed"}>
				<span class={styles.musicNote}>Couldn't mute the music</span>
			</Match>
		</Switch>
	);
}

/** An object URL of `blob`, released when it changes or the component goes away. */
function useObjectUrl(blob: Accessor<Blob | null>): Accessor<string | null> {
	const [url, setUrl] = createSignal<{ blob: Blob; url: string } | null>(null);
	createEffect(blob, (currentBlob) => {
		if (!currentBlob) return;
		const objectUrl = URL.createObjectURL(currentBlob);
		setUrl({ blob: currentBlob, url: objectUrl });
		return () => URL.revokeObjectURL(objectUrl);
	});
	return () => {
		const current = url();
		return current && current.blob === blob() ? current.url : null;
	};
}

/** The clip's blob and an object URL of it, released when the dialog goes away. */
function useClipBlob(
	id: Accessor<number>,
): Accessor<{ blob: Blob; url: string } | null> {
	const [loaded, setLoaded] = createSignal<{
		id: number;
		blob: Blob;
		url: string;
	} | null>(null);
	createEffect(id, (currentId) => {
		let objectUrl: string | null = null;
		let stale = false;
		void loadClipBlob(currentId).then((blob) => {
			if (stale || !blob) return;
			objectUrl = URL.createObjectURL(blob);
			setLoaded({ id: currentId, blob, url: objectUrl });
		});
		return () => {
			stale = true;
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	});
	return () => {
		const current = loaded();
		return current && current.id === id() ? current : null;
	};
}
