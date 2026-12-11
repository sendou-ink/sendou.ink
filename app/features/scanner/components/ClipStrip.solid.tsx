// twin-of: ClipStrip.tsx@d77c3b2a60b0
/**
 * A row of clip tiles (thumbnail, kill count, where it came from) with a
 * title and count, as shown on the landing, a session and a VoD. Tiles open
 * the clip dialog through `onPlay`.
 */
import { For, Show } from "solid-js";
import { Play } from "~/components/icons/lucide";
import { formatDuration } from "~/utils/duration";
import {
	clipChipLabel,
	clipTitle,
	modeLabel,
	stageLabel,
} from "../core/labels";
import type { ScannerClip } from "../store/clips";
import styles from "./ClipStrip.module.css";
import { useEventDateTimeFormatter } from "./format";

export function ClipStrip(props: {
	title: string;
	/** `17 / 20` next to the title; omitted = the clip count */
	count?: string;
	/** best first */
	clips: readonly ScannerClip[];
	onPlay: (clip: ScannerClip) => void;
	seeAllHref?: string;
	/** the tile's bottom line; default: when it was made */
	sourceLabel?: (clip: ScannerClip) => string;
}) {
	return (
		<Show when={props.clips.length > 0}>
			<section class={styles.strip}>
				<div class={styles.titleRow}>
					<span class={styles.title}>{props.title}</span>
					<span class={styles.count}>{props.count ?? props.clips.length}</span>
					{props.seeAllHref ? (
						<a href={props.seeAllHref} class={styles.seeAll}>
							See all →
						</a>
					) : null}
				</div>
				<div class={styles.tiles}>
					<For each={props.clips}>
						{(clip) => (
							<ClipTile
								clip={clip}
								onPlay={props.onPlay}
								sourceLabel={props.sourceLabel}
							/>
						)}
					</For>
				</div>
			</section>
		</Show>
	);
}

function ClipTile(props: {
	clip: ScannerClip;
	onPlay: (clip: ScannerClip) => void;
	sourceLabel?: (clip: ScannerClip) => string;
}) {
	const formatDate = useEventDateTimeFormatter();
	const where = () =>
		[modeLabel(props.clip.mode), stageLabel(props.clip.stage)]
			.filter(Boolean)
			.join(" · ");
	return (
		<button
			type="button"
			class={styles.tile}
			onClick={() => props.onPlay(props.clip)}
			aria-label={`Play clip: ${clipTitle(props.clip)}${where() ? ` on ${where()}` : ""}`}
		>
			<span
				class={styles.thumb}
				style={
					props.clip.thumbnail
						? { "background-image": `url(${props.clip.thumbnail})` }
						: undefined
				}
			>
				<span class={styles.play}>
					<Play size={14} aria-hidden="true" />
					{clipChipLabel(props.clip)}
				</span>
				<span class={styles.length}>
					{formatDuration(props.clip.end - props.clip.start)}
				</span>
			</span>
			<span class={[styles.where, "truncate"]}>
				{where() || "Unknown stage"}
			</span>
			<span class={[styles.source, "truncate"]}>
				{props.sourceLabel
					? props.sourceLabel(props.clip)
					: formatDate(props.clip.createdAt)}
			</span>
		</button>
	);
}
