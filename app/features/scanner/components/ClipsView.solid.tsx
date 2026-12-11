// twin-of: ClipsView.tsx@8c23feb2b197
/**
 * Clip history: the best clips across sessions, sorted by score, playable
 * in place, each downloadable and deletable. The lowest-scoring one is
 * replaced when the history is full — download anything worth keeping.
 */
import { type Accessor, createEffect, createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Download, Play, Scissors, Trash2 } from "~/components/icons/lucide";
import { downloadBlob } from "~/utils/download";
import { formatDuration } from "~/utils/duration";
import { SCANNER_PAGE } from "~/utils/urls";
import { clipTitle, modeLabel, stageLabel } from "../core/labels";
import { scannerSearchParams } from "../scanner-search-params";
import {
	deleteClip,
	deleteHistoryClips,
	loadClipBlob,
	MAX_HISTORY_CLIPS,
	type ScannerClip,
	storageUsage,
} from "../store/clips";
import { ClipDialog } from "./ClipDialog";
import styles from "./ClipsView.module.css";
import { ClipVideo } from "./ClipVideo";
import { clipFileName, refreshClips, useClips } from "./clips-feed";
import { useEventDateTimeFormatter } from "./format";
import { SessionHeader } from "./SessionHeader";

export function ClipsView() {
	const clips = useClips();
	const history = () => clips().filter((clip) => clip.bucket === "history");
	const usage = useStorageUsage(() => clips().length);
	const [trimming, setTrimming] = createSignal<ScannerClip | null>(null);

	return (
		<div class={styles.view}>
			<SessionHeader
				actions={
					history().length > 0 ? (
						<FormWithConfirm
							dialogHeading={
								history().length === 1
									? "Delete the only clip?"
									: `Delete all ${history().length} clips?`
							}
							description="Download anything you want to keep first."
							submitButtonText="Delete all"
							onConfirm={() => {
								void deleteHistoryClips().then(() => refreshClips());
							}}
						>
							<SendouButton
								size="small"
								variant="minimal-destructive"
								icon={<Trash2 />}
							>
								Delete all
							</SendouButton>
						</FormWithConfirm>
					) : null
				}
			>
				<div class={styles.title}>
					Clip history{" "}
					<span class={styles.count}>
						{history().length} / {MAX_HISTORY_CLIPS}
					</span>
				</div>
				<p class={styles.note}>
					The lowest-scoring clip is replaced when full. Download anything to
					keep it.
				</p>
			</SessionHeader>
			{history().length === 0 ? (
				<p class={styles.note}>
					No clips yet — a streak of splats while the scanner runs makes one
					(how many is in Settings).
				</p>
			) : (
				<div class={styles.grid}>
					<For each={history()} keyed={(clip) => clip.id}>
						{(clip) => <ClipCard clip={clip()} onTrim={setTrimming} />}
					</For>
				</div>
			)}
			{usage() !== null ? (
				<p class={styles.storage}>~{formatBytes(usage()!)} used</p>
			) : null}
			<Show when={trimming()}>
				{(clip) => (
					<ClipDialog
						clip={clip()}
						clips={history()}
						onPlay={setTrimming}
						onClose={() => setTrimming(null)}
						startTrimming
					/>
				)}
			</Show>
		</div>
	);
}

function ClipCard(props: {
	clip: ScannerClip;
	onTrim: (clip: ScannerClip) => void;
}) {
	const [url, setUrl] = createSignal<string | null>(null);
	const formatDate = useEventDateTimeFormatter();
	const where = () =>
		[modeLabel(props.clip.mode), stageLabel(props.clip.stage)]
			.filter(Boolean)
			.join(" · ");

	// the blob is read only once the card is played; the URL is released with the card
	createEffect(url, (current) => () => {
		if (current) URL.revokeObjectURL(current);
	});

	const play = async () => {
		const blob = await loadClipBlob(props.clip.id);
		if (blob) setUrl(URL.createObjectURL(blob));
	};

	const download = async () => {
		const blob = await loadClipBlob(props.clip.id);
		if (blob) downloadBlob(clipFileName(props.clip), blob);
	};

	const sourceHref = () => {
		const source = props.clip.source;
		return source.kind === "live"
			? scannerSearchParams.href(SCANNER_PAGE, {
					view: "session",
					id: source.sessionKey,
				})
			: scannerSearchParams.href(SCANNER_PAGE, {
					view: "vod",
					name: source.name,
				});
	};

	return (
		<div class={styles.card}>
			<Show
				when={url()}
				fallback={
					<button
						type="button"
						class={styles.thumb}
						style={
							props.clip.thumbnail
								? { "background-image": `url(${props.clip.thumbnail})` }
								: undefined
						}
						onClick={() => void play()}
						aria-label="Play clip"
					>
						<span class={styles.playBadge}>
							<Play size={18} aria-hidden="true" />
						</span>
					</button>
				}
			>
				{(src) => <ClipVideo class={styles.video} src={src()} />}
			</Show>
			<div class={styles.cardBody}>
				<div class={styles.cardTitle}>
					{clipTitle(props.clip)}
					{where() ? ` · ${where()}` : null}
				</div>
				<div class={styles.cardMeta}>
					<a href={sourceHref()} class={[styles.sourceLink, "truncate"]}>
						{props.clip.source.kind === "vod"
							? `${props.clip.source.name} · VoD`
							: `${formatDate(props.clip.createdAt)} · Live`}
					</a>
					<span class={styles.cardActions}>
						<span class={styles.length}>
							{formatDuration(props.clip.end - props.clip.start)}
							{props.clip.hasAudio ? null : " · no audio"}
						</span>
						<SendouButton
							variant="minimal"
							size="small"
							shape="circle"
							icon={<Download />}
							aria-label="Download clip"
							onClick={() => void download()}
						/>
						<SendouButton
							variant="minimal"
							size="small"
							shape="circle"
							icon={<Scissors />}
							aria-label="Trim and download clip"
							onClick={() => props.onTrim(props.clip)}
						/>
						<FormWithConfirm
							dialogHeading="Delete this clip?"
							onConfirm={() => {
								void deleteClip(props.clip.id).then(() => refreshClips());
							}}
						>
							<SendouButton
								variant="minimal-destructive"
								size="small"
								shape="circle"
								icon={<Trash2 />}
								aria-label="Delete clip"
							/>
						</FormWithConfirm>
					</span>
				</div>
			</div>
		</div>
	);
}

/** Bytes the origin uses, re-read when the clip count changes. */
function useStorageUsage(clipCount: Accessor<number>): Accessor<number | null> {
	const [usage, setUsage] = createSignal<number | null>(null);
	createEffect(clipCount, () => {
		let stale = false;
		void storageUsage().then((next) => {
			if (!stale) setUsage(next);
		});
		return () => {
			stale = true;
		};
	});
	return usage;
}

function formatBytes(bytes: number): string {
	if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
	return `${Math.round(bytes / 1024 ** 2)} MB`;
}
