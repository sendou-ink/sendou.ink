/**
 * The landing: title with the guide link and settings, two entry cards (Live / File), the clip history strip and
 * the sessions list. Anyone can capture, scan files and get clips locally;
 * only uploading (live captures) needs a login. Dropping a file anywhere here starts a scan;
 * an image opens the screenshot view instead, through the same handoff
 * Inspect uses.
 */
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { Play, SquareArrowOutUpRight, Upload } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import {
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { SCANNER_DOC_LINK, SCANNER_PAGE } from "~/utils/urls";
import { captureInProgressPersisted } from "../scanner-persisted";
import { scannerSearchParams } from "../scanner-search-params";
import { MAX_HISTORY_CLIPS, type ScannerClip } from "../store/clips";
import { newInspectKey, putInspectFrame } from "../store/inspect";
import type { VodSummary } from "../store/vods";
import { ClipDialog } from "./ClipDialog";
import { ClipStrip } from "./ClipStrip";
import { useClips } from "./clips-feed";
import { type FeedSnapshot, sessionClips, useFeed } from "./events-feed";
import styles from "./LandingView.module.css";
import { getLiveSession, startCapture, useLiveSession } from "./live-session";
import { SettingsPopover } from "./SettingsPopover";
import { SourceSelect } from "./SourceSelect";
import { isThisVisitsVodClip } from "./visit";
import { startVodScan, VOD_FILE_ACCEPT } from "./vod-scan";
import { useVods } from "./vods-feed";

/** how many history clips the landing strip shows before "See all" */
const LANDING_CLIPS = 8;

type SessionRow =
	| {
			kind: "live";
			key: number;
			startedAt: number;
			endedAt: number;
			clips: number;
	  }
	| {
			kind: "vod";
			name: string;
			savedAt: number;
			clips: number;
	  };

export function LandingView() {
	const live = useLiveSession();
	const feed = useFeed();
	const vods = useVods();
	const clips = useClips();
	const [telemetry] = useSearchParam(scannerSearchParams, "telemetry");
	const [, setParams] = useSearchParamsTyped(scannerSearchParams);
	const [over, setOver] = createSignal(false);
	const [playing, setPlaying] = createSignal<ScannerClip | null>(null);

	const canCapture = supportsCapture();
	const history = () => clips().filter((clip) => clip.bucket === "history");
	const rows = createMemo(() => sessionRows(feed(), vods(), clips()));

	const startLive = async () => {
		if (live().status === "running") {
			setParams({ view: "live" });
			return;
		}
		await startCapture();
		if (getLiveSession().status === "running") setParams({ view: "live" });
	};

	const scanFile = (file: File) => {
		if (file.type.startsWith("image/")) {
			void inspectScreenshot(file);
			return;
		}
		void startVodScan(file, { telemetry: telemetry() });
		setParams({ view: "vod", name: file.name });
	};

	const inspectScreenshot = async (file: File) => {
		const key = newInspectKey();
		await putInspectFrame(key, file);
		setParams({ view: "debug", inspect: key });
	};

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: drag-and-drop target for the whole landing; the file input is the accessible path
		<div
			class={[styles.landing, { [styles.over]: over() }]}
			onDragOver={(e) => {
				e.preventDefault();
				setOver(true);
			}}
			onDragLeave={() => setOver(false)}
			onDrop={(e) => {
				e.preventDefault();
				setOver(false);
				const file = e.dataTransfer?.files[0];
				if (file) scanFile(file);
			}}
		>
			<header class={styles.header}>
				<h1 class={styles.title}>Scanner</h1>
				<div class={styles.titleActions}>
					<LinkButton
						to={SCANNER_DOC_LINK}
						isExternal
						variant="minimal"
						size="small"
						icon={<SquareArrowOutUpRight />}
					>
						Guide
					</LinkButton>
					<SettingsPopover />
				</div>
			</header>

			<div class={styles.cards}>
				<section class={styles.card}>
					<h2 class={styles.cardTitle}>
						<Play size={16} aria-hidden="true" />
						Live
					</h2>
					<p class={styles.cardText}>
						{canCapture
							? "Watch your capture card while you play. Results upload as each game ends."
							: "Needs a desktop browser and a capture card."}
					</p>
					<div class={styles.cardActions}>
						<SendouButton
							icon={<Play />}
							isDisabled={!canCapture || live().status === "starting"}
							onClick={() => void startLive()}
						>
							{live().status === "running"
								? "Open live session"
								: live().status === "starting"
									? "Starting…"
									: "Start capture"}
						</SendouButton>
						{canCapture ? (
							<SourceSelect disabled={live().status !== "idle"} />
						) : null}
					</div>
					{live().status === "error" && live().error ? (
						<p class={styles.error} data-testid="live-capture-error">
							{live().error}
						</p>
					) : null}
					{live().status !== "running" && live().status !== "starting" ? (
						<EndedCaptureNotice />
					) : null}
				</section>
				<section class={styles.card}>
					<h2 class={styles.cardTitle}>
						<Upload size={16} aria-hidden="true" />
						File
					</h2>
					<p class={styles.cardText}>
						Scan a recorded VoD, or a screenshot to see what the scanner reads
						from it.
					</p>
					<label class={styles.dropzone}>
						Drop a video or screenshot here or{" "}
						<span class={styles.choose}>choose file</span>
						<input
							type="file"
							accept={`${VOD_FILE_ACCEPT},image/png,image/webp,image/jpeg`}
							class={styles.fileInput}
							onChange={(e) => {
								const file = e.currentTarget.files?.[0];
								e.currentTarget.value = ""; // allow re-picking the same file
								if (file) scanFile(file);
							}}
						/>
					</label>
				</section>
			</div>

			<ClipStrip
				title="Clip history"
				count={`${history().length} / ${MAX_HISTORY_CLIPS}`}
				clips={history().slice(0, LANDING_CLIPS)}
				onPlay={setPlaying}
				seeAllHref={scannerSearchParams.href(SCANNER_PAGE, { view: "clips" })}
			/>

			<section class={styles.sessions}>
				<h2 class={styles.sectionTitle}>Sessions</h2>
				<Show
					when={rows().length > 0}
					fallback={
						<p class={styles.empty}>
							{feed().loaded
								? "Your sessions show up here once you have played with the scanner running."
								: ""}
						</p>
					}
				>
					<div class={styles.rows}>
						<For each={rows()} keyed={rowKey}>
							{(row) => <SessionRowItem row={row()} />}
						</For>
					</div>
				</Show>
			</section>

			<Show when={playing()}>
				{(clip) => (
					<ClipDialog
						clip={clip()}
						clips={history()}
						onPlay={setPlaying}
						onClose={() => setPlaying(null)}
					/>
				)}
			</Show>
		</div>
	);
}

/** A capture this tab was running when the page went away, so it ended without Stop or an error to show. */
function EndedCaptureNotice() {
	const [endedCapture] = usePersistedState(captureInProgressPersisted);

	const reason = (endedAt: number | null) =>
		wasDiscarded()
			? "because the browser discarded the tab to save memory"
			: endedAt
				? "because the page was reloaded or left"
				: "because the tab crashed or was closed by the browser";

	return (
		<Show when={endedCapture()}>
			{(ended) => (
				<p class={styles.endedNotice} data-testid="ended-capture-notice">
					The capture started at <ShortTime at={ended().since} /> stopped
					<Show when={ended().endedAt}>
						{(endedAt) => (
							<>
								{" "}
								at <ShortTime at={endedAt()} />
							</>
						)}
					</Show>{" "}
					{reason(ended().endedAt)}. Start the capture again to keep scanning.
				</p>
			)}
		</Show>
	);
}

function ShortTime(props: { at: number }) {
	return (
		<LocaleTime
			date={Temporal.Instant.fromEpochMilliseconds(props.at)}
			options={{ timeStyle: "short" }}
			inline
		/>
	);
}

/** Chrome's flag for a tab it unloaded in the background and reloaded on return. */
function wasDiscarded(): boolean {
	return (document as { wasDiscarded?: boolean }).wasDiscarded === true;
}

function SessionRowItem(props: { row: SessionRow }) {
	const href = () => {
		const row = props.row;
		return row.kind === "live"
			? scannerSearchParams.href(SCANNER_PAGE, {
					view: "session",
					id: row.key,
				})
			: scannerSearchParams.href(SCANNER_PAGE, {
					view: "vod",
					name: row.name,
				});
	};
	return (
		<a href={href()} class={styles.row}>
			<span class={styles.rowTitle}>
				<Switch>
					<Match when={props.row.kind === "live" ? props.row : null}>
						{(row) => (
							<LocaleTimeRange
								from={Temporal.Instant.fromEpochMilliseconds(row().startedAt)}
								to={Temporal.Instant.fromEpochMilliseconds(row().endedAt)}
								options={{ dateStyle: "medium", timeStyle: "short" }}
								inline
							/>
						)}
					</Match>
					<Match when={props.row.kind === "vod" ? props.row : null}>
						{(row) => (
							<>
								<span class="truncate">{row().name}</span>
								<span class={styles.tag}>VoD</span>
								<LocaleTime
									date={Temporal.Instant.fromEpochMilliseconds(row().savedAt)}
									options={{ dateStyle: "medium" }}
									inline
									class={styles.rowDate}
								/>
							</>
						)}
					</Match>
				</Switch>
			</span>
			<span class={styles.rowStats}>
				{props.row.clips > 0
					? `${props.row.clips} ${props.row.clips === 1 ? "clip" : "clips"}`
					: null}
			</span>
		</a>
	);
}

function rowKey(row: SessionRow): string {
	return row.kind === "live" ? `live-${row.key}` : `vod-${row.name}`;
}

function sessionRows(
	feed: FeedSnapshot,
	vods: readonly VodSummary[],
	clips: readonly ScannerClip[],
): SessionRow[] {
	const liveRows: SessionRow[] = feed.sessions.map((session) => ({
		kind: "live",
		key: session.key,
		startedAt: session.startedAt,
		endedAt: session.endedAt,
		clips: sessionClips(feed, session, clips).length,
	}));
	const vodRows: SessionRow[] = vods.map((vod) => ({
		kind: "vod",
		name: vod.name,
		savedAt: vod.savedAt,
		clips: clips.filter((clip) => isThisVisitsVodClip(clip, vod.name)).length,
	}));
	return [...liveRows, ...vodRows].sort((a, b) => rowTime(b) - rowTime(a));
}

function rowTime(row: SessionRow): number {
	return row.kind === "live" ? row.endedAt : row.savedAt;
}

/** A desktop browser with camera access; phones can't drive a capture card. */
function supportsCapture(): boolean {
	return (
		typeof navigator !== "undefined" &&
		Boolean(navigator.mediaDevices?.getUserMedia) &&
		typeof OffscreenCanvas !== "undefined" &&
		!matchMedia("(pointer: coarse) and (max-width: 900px)").matches
	);
}
