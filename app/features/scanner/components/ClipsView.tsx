import clsx from "clsx";
/**
 * Clip history: the best clips across sessions, sorted by score, playable
 * in place, each downloadable and deletable. The lowest-scoring one is
 * replaced when the history is full — download anything worth keeping.
 */
import { Download, Play, Scissors, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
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
	const history = clips.filter((clip) => clip.bucket === "history");
	const usage = useStorageUsage(clips.length);
	const [trimming, setTrimming] = useState<ScannerClip | null>(null);

	return (
		<div className={styles.view}>
			<SessionHeader
				actions={
					history.length > 0 ? (
						<FormWithConfirm
							dialogHeading={
								history.length === 1
									? "Delete the only clip?"
									: `Delete all ${history.length} clips?`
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
				<div className={styles.title}>
					Clip history{" "}
					<span className={styles.count}>
						{history.length} / {MAX_HISTORY_CLIPS}
					</span>
				</div>
				<p className={styles.note}>
					The lowest-scoring clip is replaced when full. Download anything to
					keep it.
				</p>
			</SessionHeader>
			{history.length === 0 ? (
				<p className={styles.note}>
					No clips yet — a streak of splats while the scanner runs makes one
					(how many is in Settings).
				</p>
			) : (
				<div className={styles.grid}>
					{history.map((clip) => (
						<ClipCard key={clip.id} clip={clip} onTrim={setTrimming} />
					))}
				</div>
			)}
			{usage !== null ? (
				<p className={styles.storage}>~{formatBytes(usage)} used</p>
			) : null}
			{trimming ? (
				<ClipDialog
					clip={trimming}
					clips={history}
					onPlay={setTrimming}
					onClose={() => setTrimming(null)}
					startTrimming
				/>
			) : null}
		</div>
	);
}

function ClipCard({
	clip,
	onTrim,
}: {
	clip: ScannerClip;
	onTrim: (clip: ScannerClip) => void;
}) {
	const [url, setUrl] = useState<string | null>(null);
	const formatDate = useEventDateTimeFormatter();
	const where = [modeLabel(clip.mode), stageLabel(clip.stage)]
		.filter(Boolean)
		.join(" · ");

	// the blob is read only once the card is played; the URL is released with the card
	useEffect(
		() => () => {
			if (url) URL.revokeObjectURL(url);
		},
		[url],
	);

	const play = async () => {
		const blob = await loadClipBlob(clip.id);
		if (blob) setUrl(URL.createObjectURL(blob));
	};

	const download = async () => {
		const blob = await loadClipBlob(clip.id);
		if (blob) downloadBlob(clipFileName(clip), blob);
	};

	const sourceHref =
		clip.source.kind === "live"
			? scannerSearchParams.href(SCANNER_PAGE, {
					view: "session",
					id: clip.source.sessionKey,
				})
			: scannerSearchParams.href(SCANNER_PAGE, {
					view: "vod",
					name: clip.source.name,
				});

	return (
		<div className={styles.card}>
			{url ? (
				<ClipVideo className={styles.video} src={url} />
			) : (
				<button
					type="button"
					className={styles.thumb}
					style={
						clip.thumbnail
							? { backgroundImage: `url(${clip.thumbnail})` }
							: undefined
					}
					onClick={() => void play()}
					aria-label="Play clip"
				>
					<span className={styles.playBadge}>
						<Play size={18} aria-hidden />
					</span>
				</button>
			)}
			<div className={styles.cardBody}>
				<div className={styles.cardTitle}>
					{clipTitle(clip)}
					{where ? ` · ${where}` : null}
				</div>
				<div className={styles.cardMeta}>
					<Link
						to={sourceHref}
						className={clsx(styles.sourceLink, "truncate")}
						defaultShouldRevalidate={false}
					>
						{clip.source.kind === "vod"
							? `${clip.source.name} · VoD`
							: `${formatDate(clip.createdAt)} · Live`}
					</Link>
					<span className={styles.cardActions}>
						<span className={styles.length}>
							{formatDuration(clip.end - clip.start)}
							{clip.hasAudio ? null : " · no audio"}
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
							onClick={() => onTrim(clip)}
						/>
						<FormWithConfirm
							dialogHeading="Delete this clip?"
							onConfirm={() => {
								void deleteClip(clip.id).then(() => refreshClips());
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
function useStorageUsage(clipCount: number): number | null {
	const [usage, setUsage] = useState<number | null>(null);
	useEffect(() => {
		let stale = false;
		void storageUsage().then((next) => {
			if (!stale) setUsage(next);
		});
		return () => {
			stale = true;
		};
	}, [clipCount]);
	return usage;
}

function formatBytes(bytes: number): string {
	if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
	return `${Math.round(bytes / 1024 ** 2)} MB`;
}
