// twin-of: VodClipsPanel.tsx@79910dacd19a
/**
 * A scanned file's clip criteria under its header: changing them re-cuts the
 * clips off the saved scan (vod-clip-cutter.ts), no rescan. A scan from an
 * earlier visit kept no clips, so it asks for its file to cut them.
 */

import { Show } from "solid-js";
import { FolderOpen } from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal";
import type { ClipCriteria } from "../core/clips/criteria";
import { ClipCriteriaFields } from "./ClipCriteriaFields";
import type { ScanEvent } from "./session-data";
import styles from "./VodClipsPanel.module.css";
import {
	cutVodClips,
	MAX_VOD_CLIPS,
	updateVodClipCriteria,
	useVodClipCriteria,
	useVodClipsWork,
	type VodClipsWork,
} from "./vod-clip-cutter";
import {
	rememberVisitVodFile,
	VOD_FILE_ACCEPT,
	visitVodFile,
} from "./vod-scan";

export function VodClipsPanel(props: {
	name: string;
	events: readonly ScanEvent[];
}) {
	const criteria = useVodClipCriteria();
	const work = useVodClipsWork(() => props.name);
	const [file, setFile] = createSeededSignal(() => visitVodFile(props.name));

	const changeCriteria = (patch: Partial<ClipCriteria>) => {
		updateVodClipCriteria(patch);
		const current = file();
		if (current) {
			void cutVodClips({
				name: props.name,
				file: current,
				events: props.events,
			});
		}
	};

	return (
		<section class={styles.panel} aria-label="Clip criteria">
			<ClipCriteriaFields
				idPrefix="vod-clips"
				criteria={criteria()}
				onChange={changeCriteria}
			/>
			{!file() ? (
				<div class={styles.status}>
					<span>
						Open the file again to cut its clips: only its scan was saved.
					</span>
					<label class={styles.fileButton}>
						<FolderOpen size={14} />
						Open file
						<input
							type="file"
							accept={VOD_FILE_ACCEPT}
							onChange={(e) => {
								const picked = e.currentTarget.files?.[0];
								e.currentTarget.value = "";
								if (!picked) return;
								rememberVisitVodFile(picked);
								setFile(() => picked);
								void cutVodClips({
									name: props.name,
									file: picked,
									events: props.events,
								});
							}}
						/>
					</label>
				</div>
			) : (
				<Show when={work()}>
					{(currentWork) => (
						<div class={styles.status}>
							<WorkStatus work={currentWork()} />
						</div>
					)}
				</Show>
			)}
		</section>
	);
}

function WorkStatus(props: { work: VodClipsWork }) {
	return (
		<>
			{props.work.state === "cutting" ? (
				props.work.total > 0 ? (
					`Saving clip ${Math.min(props.work.done + 1, props.work.total)}/${props.work.total}…`
				) : null
			) : props.work.error ? (
				<span class={styles.error}>Clips: {props.work.error}</span>
			) : props.work.qualifying === 0 ? (
				"No streaks meet these criteria."
			) : props.work.qualifying > MAX_VOD_CLIPS ? (
				`The best ${MAX_VOD_CLIPS} of ${props.work.qualifying} streaks are clipped.`
			) : null}
		</>
	);
}
