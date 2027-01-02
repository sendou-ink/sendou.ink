/**
 * The running capture: the past-session screen with a live header — the
 * capture preview, the LIVE/IDLE status line, Stop — over the same
 * SessionView. The capture itself lives in live-session.ts and outlives this view.
 */

import { createEffect } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Square } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { useUser } from "~/features/auth/core/user";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { modeLabel, stageLabel } from "../core/labels";
import { scannerSearchParams } from "../scanner-search-params";
import { loadEventFrame } from "../store/events";
import { useClips } from "./clips-feed";
import { EventFeed } from "./EventFeed";
import { ExportMenu } from "./ExportMenu";
import {
	currentSession,
	isReadingGame,
	newestSessionKey,
	sessionClips,
	useFeed,
} from "./events-feed";
import { utcDay } from "./format";
import styles from "./LiveView.module.css";
import {
	saveCurrentFrameAsFixture,
	stopCapture,
	useLiveSession,
} from "./live-session";
import { SessionHeader } from "./SessionHeader";
import { SessionView } from "./SessionView";
import { SettingsPopover, sessionLabel } from "./SettingsPopover";
import { matchContaining } from "./sendou-ingest";
import type { ScanEvent } from "./session-data";
import { sendLive } from "./upload";
import { useScannerSettings } from "./useScannerSettings";

export function LiveView() {
	const live = useLiveSession();
	const feed = useFeed();
	const clips = useClips();
	const settings = useScannerSettings();
	const user = useUser();
	const [, setParams] = useSearchParamsTyped(scannerSearchParams);
	let video: HTMLVideoElement | undefined;

	const session = () => currentSession(feed());
	const events = () => session()?.events ?? [];
	const newest = () => session()?.built.at(-1);
	const reading = () => isReadingGame(session());
	const uploadNote = () =>
		!user()
			? "Upload off (log in)"
			: settings().upload
				? "Upload on ✓"
				: "Upload off";
	const clipsNote = () => {
		const state = live();
		return state.clips === "on"
			? state.hasAudio
				? state.audioSignal === "failed"
					? "Clips on · audio encoder failed, clips are silent"
					: state.audioSignal === "muted"
						? "Clips on · audio input muted by the browser"
						: state.audioSignal === "ended"
							? "Clips on · audio input stopped"
							: state.audioSignal === "silent"
								? "Clips on · Audio ✓ but only silence is coming in"
								: "Clips on · Audio ✓"
				: settings().audioSource === "off"
					? "Clips on · audio off"
					: `Clips on · no audio${state.audioError ? ` (${state.audioError})` : ""}`
			: state.clips === "unsupported"
				? "Clips need a Chromium browser"
				: state.clips === "failed"
					? "Clips unavailable for this source"
					: "Clips off";
	};

	createEffect(
		() => live().stream,
		(stream) => {
			if (video && video.srcObject !== stream) {
				video.srcObject = stream;
			}
		},
	);

	const stop = () => {
		stopCapture();
		setParams({ view: "home" });
	};

	return (
		<SessionView
			kind="live"
			built={session()?.built ?? []}
			events={events()}
			originT={session()?.originT ?? 0}
			clips={sessionClips(feed(), session(), clips()).filter(
				(clip) => clip.bucket === "session",
			)}
			clipsTitle="Clips this session"
			running
			canUpload={Boolean(user())}
			onUpload={(built) => {
				const id = built.sources[0]?.id;
				if (id !== undefined) {
					void sendLive(matchContaining(id), newestSessionKey());
				}
			}}
			getFrame={frameLoader}
			emptyText="Play a game — it shows up here once its results screen is read."
			header={(info) => (
				<SessionHeader
					actions={
						<>
							<ExportMenu
								built={info.built}
								events={events()}
								source={{
									label: sessionLabel(
										session()?.startedAt ?? live().since ?? 0,
									),
									originT: session()?.originT ?? 0,
								}}
								clipsByMatch={info.clipsByMatch}
								fileBase={`scanner-${utcDay(session()?.startedAt ?? Temporal.Now.instant().epochMilliseconds)}`}
							/>
							<SendouButton
								size="small"
								variant="destructive"
								icon={<Square />}
								onClick={stop}
							>
								Stop
							</SendouButton>
							<SettingsPopover onSaveFrame={saveCurrentFrameAsFixture} />
						</>
					}
				>
					<div class={styles.liveHeader}>
						<video
							ref={video}
							class={styles.preview}
							muted
							playsinline
							autoplay
						/>
						<div class={styles.feed}>
							<EventFeed
								events={events()}
								matches={info.built.map((built) => built.match)}
								originT={session()?.originT ?? 0}
							/>
						</div>
						<div class={styles.status}>
							<div class={styles.statusLine}>
								{reading() && newest() ? (
									<span class={styles.game}>
										{[
											modeLabel(newest()!.match.mode),
											stageLabel(newest()!.match.stage),
										]
											.filter(Boolean)
											.join(" · ")}
									</span>
								) : null}
							</div>
							<div class={styles.meta}>
								{live().since !== null ? (
									<>
										since{" "}
										<LocaleTime
											date={Temporal.Instant.fromEpochMilliseconds(
												live().since!,
											)}
											options={{ timeStyle: "short" }}
											inline
										/>
									</>
								) : null}
								{info.summaryLine ? ` · ${info.summaryLine}` : null}
							</div>
							<div class={styles.notes}>
								{uploadNote()} · {clipsNote()}
								{live().failedFrames > 0
									? ` · ${live().failedFrames} frame${live().failedFrames === 1 ? "" : "s"} skipped (analysis failed)`
									: null}
							</div>
							{live().error ? (
								<div class={styles.error}>{live().error}</div>
							) : null}
						</div>
					</div>
				</SessionHeader>
			)}
		/>
	);
}

function frameLoader(event: ScanEvent) {
	return event.hasFrame && event.id !== undefined
		? () => loadEventFrame(event.id!)
		: undefined;
}
