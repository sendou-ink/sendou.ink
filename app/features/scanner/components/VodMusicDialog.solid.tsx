// twin-of: VodMusicDialog.tsx@8ddb0e237bc4
/**
 * The VoD view's "Remove music": the whole file searched for battle music,
 * then saved again without it (capture/vod-music.ts). A scan from an
 * earlier visit asks for its file first. Closing the dialog stops the work.
 */

import { createEffect, createSignal, Match, Switch } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { Download, FolderOpen } from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { startVodMusicRemoval, type VodMusicState } from "../capture/vod-music";
import { formatTime } from "../core/format";
import styles from "./VodMusicDialog.module.css";
import {
	rememberVisitVodFile,
	VOD_FILE_ACCEPT,
	visitVodFile,
} from "./vod-scan";

export function VodMusicDialog(props: { name: string; onClose: () => void }) {
	const [file, setFile] = createSeededSignal(() => visitVodFile(props.name));
	const [state, setState] = createSignal<VodMusicState | null>(null);
	let removal: ReturnType<typeof startVodMusicRemoval> | null = null;
	const stateOf = <S extends VodMusicState["status"]>(status: S) => {
		const current = state();
		return current?.status === status
			? (current as Extract<VodMusicState, { status: S }>)
			: null;
	};

	createEffect(file, (currentFile) => {
		if (!currentFile) return;
		const started = startVodMusicRemoval(currentFile, (next) => setState(next));
		removal = started;
		return () => started.cancel();
	});

	return (
		<SendouDialog
			isDismissable
			onClose={props.onClose}
			heading="Remove battle music"
		>
			<div class={styles.body}>
				<Switch>
					<Match when={!file()}>
						<p>
							Open <b>{props.name}</b> again: only its scan was saved.
						</p>
						<label class={styles.fileButton}>
							<FolderOpen size={16} />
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
								}}
							/>
						</label>
					</Match>
					<Match when={stateOf("finding")}>
						{(finding) => (
							<Progress
								label="Looking for battle music…"
								fraction={finding().fraction}
							/>
						)}
					</Match>
					<Match when={stateOf("found")}>
						{(found) => (
							<>
								<p>
									Found {formatTime(found().seconds)} of battle music (
									{found().titles.join(", ")}).
								</p>
								<p class={styles.note}>
									The video is copied as it is. The sound without the music
									becomes the first audio track and the original sound is kept
									as a second one. Music that isn't a battle track, like the
									lobby's or your own, stays in.
								</p>
								<SendouButton
									icon={<Download />}
									onClick={() => void removal?.save()}
								>
									Save video
								</SendouButton>
							</>
						)}
					</Match>
					<Match when={stateOf("writing")}>
						{(writing) => (
							<>
								<Progress
									label="Writing the video…"
									fraction={writing().fraction}
								/>
								<p class={styles.note}>
									Keep this open until it's done. Closing it stops the work.
								</p>
							</>
						)}
					</Match>
					<Match when={state()?.status === "saved"}>
						<p>Done! The video without the battle music was saved.</p>
					</Match>
					<Match when={state()?.status === "no-music"}>
						<p>No battle music was found in this file.</p>
					</Match>
					<Match when={stateOf("error")}>
						{(error) => (
							<p class={styles.error}>
								Couldn't remove the music: {error().message}
							</p>
						)}
					</Match>
				</Switch>
			</div>
		</SendouDialog>
	);
}

function Progress(props: { label: string; fraction: number }) {
	return (
		<div class={styles.progressRow}>
			<span>
				{props.label} {Math.round(props.fraction * 100)}%
			</span>
			<progress class={styles.progress} value={props.fraction} max={1} />
		</div>
	);
}
