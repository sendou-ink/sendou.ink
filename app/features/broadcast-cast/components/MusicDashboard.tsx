import { createMemo, createSignal, For, Show } from "solid-js";
import { Dropzone, DropzoneAction } from "~/components/Dropzone";
import { SendouButton } from "~/components/elements/Button";
import { Input } from "~/components/Input";
import {
	ChevronDown,
	ChevronUp,
	Music,
	Pause,
	Play,
	Shuffle,
	SkipBack,
	SkipForward,
	Square,
	Trash2,
} from "~/components/icons/lucide";
import { BROADCAST_MUSIC_TITLE_MAX_LENGTH } from "~/features/broadcast/broadcast-constants";
import type {
	MusicFileProblem,
	useMusicLibrary,
} from "~/features/broadcast/broadcast-music-hooks";
import type {
	BroadcastMusic,
	BroadcastMusicTrack,
} from "~/features/broadcast/broadcast-types";
import { formatClock } from "~/features/broadcast/broadcast-utils";
import * as MusicPlayback from "~/features/broadcast/core/MusicPlayback";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/broadcast-cast-mutations";
import { useCastMutation, useVolumeFader } from "../broadcast-cast-hooks";
import styles from "./MusicDashboard.module.css";

type MusicLibrary = ReturnType<typeof useMusicLibrary>;

/**
 * What the music on air is playing and its controls, applying right away: play/pause, skip, stop and its volume, with
 * casters also the one it has while they're heard.
 * Playing plays this browser's library, or resumes the music another dashboard's library was playing.
 */
export function MusicControls(props: {
	music: BroadcastMusic | null;
	library: MusicLibrary;
	/** Whether any casters can be muted and unmuted, the music having a volume for each. */
	hasCasters: boolean;
	/** The server's clock, `null` until hydrated. */
	now: number | null;
	onShowLibrary: () => void;
}) {
	const { t } = useTranslation(["broadcast"]);
	const skipMusic = useCastMutation(mutations.skipMusic);
	const pauseMusic = useCastMutation(mutations.pauseMusic);
	const playMusic = useCastMutation(mutations.playMusic);
	const stopMusic = useCastMutation(mutations.stopMusic);
	const setMusicShuffle = useCastMutation(mutations.setMusicShuffle);
	const setMusicVolume = useCastMutation(mutations.setMusicVolume);
	const setMusicVolumeUnderCasters = useCastMutation(
		mutations.setMusicVolumeUnderCasters,
	);
	const libraryTracks = () => props.library.tracks() ?? [];
	const playing = createMemo(() =>
		props.now === null ? null : MusicPlayback.current(props.music, props.now),
	);
	const isOtherLibrary = () => {
		const tracks = props.library.tracks();

		return Boolean(
			props.music && tracks && !isPlayingLibrary(props.music, tracks),
		);
	};
	const tracksToPlay = () =>
		props.music && isOtherLibrary() ? props.music.tracks : libraryTracks();
	const isPlaying = () => Boolean(playing() && !playing()!.isPaused);
	const isShuffled = () =>
		props.music ? MusicPlayback.playsShuffled(props.music) : false;
	const volumeLabel = () =>
		props.hasCasters
			? t("broadcast:dashboard.music.volumeCastersMuted")
			: t("broadcast:dashboard.music.volume");

	return (
		<Show
			when={props.music || libraryTracks().length > 0}
			fallback={
				<section class="stack xs items-start">
					<span class="text-sm font-semi-bold">
						{t("broadcast:dashboard.music.header")}
					</span>
					<SendouButton
						size="small"
						variant="outlined"
						icon={<Music />}
						onClick={() => props.onShowLibrary()}
					>
						{t("broadcast:dashboard.music.addMusic")}
					</SendouButton>
				</section>
			}
		>
			<section
				class="stack sm"
				aria-label={t("broadcast:dashboard.music.header")}
			>
				<span class="text-sm font-semi-bold">
					{t("broadcast:dashboard.music.header")}
				</span>
				<div class={styles.player}>
					<div class={styles.playing}>
						<Show
							when={playing()}
							fallback={
								<span class="text-sm text-lighter">
									{t("broadcast:dashboard.music.stopped")}
								</span>
							}
						>
							{(current) => (
								<>
									<span class="text-sm font-semi-bold truncate">
										{current().track.title}
									</span>
									<span class="text-xs text-lighter truncate">
										{[
											current().track.artist,
											`${formatClock(current().positionMs)} / ${formatClock(current().track.durationMs)}`,
										]
											.filter(Boolean)
											.join(" · ")}
									</span>
								</>
							)}
						</Show>
					</div>
					<div class="stack horizontal xs items-center">
						<SendouButton
							size="small"
							variant="minimal"
							shape="square"
							icon={<SkipBack />}
							isDisabled={!playing()}
							onClick={() => {
								const current = playing();
								if (current) {
									skipMusic({
										direction: "previous",
										trackId: current.track.id,
									});
								}
							}}
							aria-label={t("broadcast:dashboard.music.previous")}
						/>
						{isPlaying() ? (
							<SendouButton
								size="small"
								shape="square"
								icon={<Pause />}
								onClick={() => pauseMusic({})}
								aria-label={t("broadcast:dashboard.music.pause")}
								testId="broadcast-music-pause"
							/>
						) : (
							<SendouButton
								size="small"
								shape="square"
								icon={<Play />}
								isDisabled={tracksToPlay().length === 0}
								onClick={() => playMusic({ tracks: tracksToPlay() })}
								aria-label={t("broadcast:dashboard.music.play")}
								testId="broadcast-music-play"
							/>
						)}
						<SendouButton
							size="small"
							variant="minimal"
							shape="square"
							icon={<SkipForward />}
							isDisabled={!playing()}
							onClick={() => {
								const current = playing();
								if (current) {
									skipMusic({
										direction: "next",
										trackId: current.track.id,
									});
								}
							}}
							aria-label={t("broadcast:dashboard.music.next")}
						/>
						<SendouButton
							size="small"
							variant="minimal"
							shape="square"
							icon={<Square />}
							isDisabled={!props.music}
							onClick={() => stopMusic({})}
							aria-label={t("broadcast:dashboard.music.stop")}
						/>
						<SendouButton
							size="small"
							variant={isShuffled() ? undefined : "minimal"}
							shape="square"
							icon={<Shuffle />}
							isDisabled={!props.music}
							onClick={() => setMusicShuffle({ isShuffled: !isShuffled() })}
							aria-label={t("broadcast:dashboard.music.shuffle")}
							aria-pressed={isShuffled() ? "true" : "false"}
							title={t("broadcast:dashboard.music.shuffle")}
							testId="broadcast-music-shuffle"
						/>
					</div>
					<Show when={props.music}>
						{(music) => (
							<div class={styles.volumes}>
								<VolumeSlider
									label={volumeLabel()}
									saved={music().volume}
									save={(volume) => setMusicVolume({ volume })}
									testId="broadcast-music-volume"
								/>
								{props.hasCasters ? (
									<VolumeSlider
										label={t("broadcast:dashboard.music.volumeCastersUnmuted")}
										saved={music().volumeUnderCasters ?? music().volume}
										save={(volume) => setMusicVolumeUnderCasters({ volume })}
										testId="broadcast-music-volume-under-casters"
									/>
								) : null}
							</div>
						)}
					</Show>
				</div>
				<span class="text-xs text-lighter">
					{isOtherLibrary()
						? t("broadcast:dashboard.music.otherLibrary")
						: t("broadcast:dashboard.music.heardOn")}
				</span>
			</section>
		</Show>
	);
}

/**
 * This browser's music library: files dropped in are kept here and sent straight to the OBS sources, never uploaded.
 * Their title and artist come from the files' tags, editable, and their order is the playlist's.
 * Changes to the library playing change the music on air too.
 */
export function MusicLibraryPanel(props: {
	music: BroadcastMusic | null;
	library: MusicLibrary;
}) {
	const { t } = useTranslation(["broadcast"]);
	const stopMusic = useCastMutation(mutations.stopMusic);
	const setMusicTracks = useCastMutation(mutations.setMusicTracks);
	const [isAdding, setIsAdding] = createSignal(false);
	const [problems, setProblems] = createSignal<
		Array<{ name: string; problem: MusicFileProblem }>
	>([]);
	const tracks = () => props.library.tracks() ?? [];

	/** The music on air following the library's change, when it plays this library. */
	const changeLibrary = async (
		change: () => Promise<BroadcastMusicTrack[]>,
	) => {
		const wasPlaying = Boolean(
			props.music && isPlayingLibrary(props.music, tracks()),
		);
		const changed = await change();
		if (!wasPlaying) return;

		if (changed.length === 0) stopMusic({});
		else setMusicTracks({ tracks: changed });
	};

	const add = async (files: File[]) => {
		setIsAdding(true);
		try {
			await changeLibrary(async () => {
				const added = await props.library.add(files);
				setProblems(added.problems);
				return added.tracks;
			});
		} finally {
			setIsAdding(false);
		}
	};

	return (
		<div class="stack lg">
			<p class="text-sm text-lighter">
				{t("broadcast:dashboard.music.explanation")}
			</p>
			<Dropzone
				accept="audio/*"
				multiple
				onFiles={(files) => void add(files)}
				disabled={isAdding()}
			>
				{isAdding() ? (
					t("broadcast:dashboard.music.adding")
				) : (
					<>
						{t("broadcast:dashboard.music.drop")}{" "}
						<DropzoneAction>
							{t("broadcast:dashboard.music.choose")}
						</DropzoneAction>
					</>
				)}
			</Dropzone>
			{problems().length > 0 ? (
				<ul class="text-sm text-warning">
					<For each={problems()}>
						{({ name, problem }) => (
							<li>
								{t(`broadcast:dashboard.music.problem.${problem}`, { name })}
							</li>
						)}
					</For>
				</ul>
			) : null}
			{tracks().length > 0 ? (
				<ol class={styles.tracks}>
					<For each={tracks()} keyed={(track) => track.id}>
						{(track, i) => (
							<TrackRow
								track={track()}
								isFirst={i() === 0}
								isLast={i() === tracks().length - 1}
								onChange={(changed) =>
									changeLibrary(() => props.library.update(changed))
								}
								onMove={(by) =>
									changeLibrary(() => props.library.move(track().id, i() + by))
								}
								onRemove={() =>
									changeLibrary(() => props.library.remove(track().id))
								}
							/>
						)}
					</For>
				</ol>
			) : props.library.tracks() ? (
				<p class="text-sm text-lighter">
					{t("broadcast:dashboard.music.empty")}
				</p>
			) : null}
		</div>
	);
}

function TrackRow(props: {
	track: BroadcastMusicTrack;
	isFirst: boolean;
	isLast: boolean;
	onChange: (track: BroadcastMusicTrack) => void;
	onMove: (by: -1 | 1) => void;
	onRemove: () => void;
}) {
	const { t } = useTranslation(["broadcast"]);

	const changeText = (field: "title" | "artist", input: HTMLInputElement) => {
		const text = input.value.trim() || null;
		if (field === "title" && !text) {
			// a track can't go without a title, the one it keeps shows again
			input.value = props.track.title;
			return;
		}
		if (text === props.track[field]) return;

		props.onChange({ ...props.track, [field]: text });
	};

	return (
		<li class={styles.track}>
			<div class={styles.fields}>
				<Input
					aria-label={t("broadcast:dashboard.music.title")}
					defaultValue={props.track.title}
					placeholder={t("broadcast:dashboard.music.title")}
					maxLength={BROADCAST_MUSIC_TITLE_MAX_LENGTH}
					onBlur={(event) => changeText("title", event.currentTarget)}
				/>
				<Input
					aria-label={t("broadcast:dashboard.music.artist")}
					defaultValue={props.track.artist ?? ""}
					placeholder={t("broadcast:dashboard.music.artist")}
					maxLength={BROADCAST_MUSIC_TITLE_MAX_LENGTH}
					onBlur={(event) => changeText("artist", event.currentTarget)}
				/>
			</div>
			<span class={[styles.duration, "text-xs text-lighter"]}>
				{formatClock(props.track.durationMs)}
			</span>
			<div class={styles.actions}>
				<SendouButton
					size="miniscule"
					variant="minimal"
					shape="square"
					icon={<ChevronUp />}
					isDisabled={props.isFirst}
					onClick={() => props.onMove(-1)}
					aria-label={t("broadcast:dashboard.music.moveUp")}
				/>
				<SendouButton
					size="miniscule"
					variant="minimal"
					shape="square"
					icon={<ChevronDown />}
					isDisabled={props.isLast}
					onClick={() => props.onMove(1)}
					aria-label={t("broadcast:dashboard.music.moveDown")}
				/>
				<SendouButton
					size="miniscule"
					variant="minimal-destructive"
					shape="square"
					icon={<Trash2 />}
					onClick={() => props.onRemove()}
					aria-label={t("broadcast:dashboard.music.remove")}
				/>
			</div>
		</li>
	);
}

function VolumeSlider(props: {
	label: string;
	saved: number;
	save: (volume: number) => void;
	testId: string;
}) {
	const { volume, change, release } = useVolumeFader({
		saved: () => props.saved,
		save: (newVolume) => props.save(newVolume),
	});

	return (
		<label class={styles.volume}>
			<span class="text-xs text-lighter">{props.label}</span>
			<input
				type="range"
				min={0}
				max={100}
				value={volume()}
				onInput={(event) => change(Number(event.currentTarget.value))}
				onPointerUp={release}
				onKeyUp={release}
				onBlur={release}
				data-testid={props.testId}
			/>
			<span class={[styles.volumeValue, "text-xs"]}>{volume()}%</span>
		</label>
	);
}

/** Whether the music plays tracks of this library only, so changing the library changes it. */
function isPlayingLibrary(
	music: BroadcastMusic,
	libraryTracks: BroadcastMusicTrack[],
) {
	return music.tracks.every((track) =>
		libraryTracks.some((libraryTrack) => libraryTrack.id === track.id),
	);
}
