// twin-of: VodView.tsx@68b7532a027c
/**
 * A scanned file: deliberately the live screen with a different header —
 * a progress bar where the LIVE pill is, a frame preview where the capture
 * preview is, and the same cards filling in underneath as games are found.
 * Leaving the scanner page cancels a running scan; nothing of it is saved. A finished scan (this visit's, from
 * vod-scan.ts, or a saved one from the store) shows its numbers, its clip
 * criteria (VodClipsPanel), Add to VoDs and Delete.
 */
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	GraduationCap,
	Trash2,
	Video,
	VolumeX,
} from "~/components/icons/lucide";
import { LogInPopover } from "~/components/LogInPopover";
import { useUser } from "~/features/auth/core/user";
import {
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { SCANNER_PAGE } from "~/utils/urls";
import type { ScanTelemetry } from "../core/detectors/telemetry";
import { formatTime } from "../core/format";
import { isHistoryOnly } from "../core/match-builder";
import { scannerSearchParams } from "../scanner-search-params";
import { deleteVodClips } from "../store/clips";
import { deleteVod, loadVodEventFrame, loadVodScanLog } from "../store/vods";
import { refreshClips, useClips } from "./clips-feed";
import { ExportMenu } from "./ExportMenu";
import { NotFound } from "./NotFound";
import { ScanWorkers } from "./ScanWorkers";
import { SessionHeader, StatusPill } from "./SessionHeader";
import { SessionView } from "./SessionView";
import { sendouUpload } from "./sendou-upload";
import type { GetScanLog, ScanEvent } from "./session-data";
import { useDebug } from "./use-debug";
import { VodClipsPanel } from "./VodClipsPanel";
import { VodMusicDialog } from "./VodMusicDialog";
import styles from "./VodView.module.css";
import { isThisVisitsVodClip } from "./visit";
import { cancelVodClips } from "./vod-clip-cutter";
import { cachedBuild, useStoredVod } from "./vod-data";
import {
	startVodScan,
	useVodScan,
	useVodScanProgress,
	VOD_FILE_ACCEPT,
	vodScanFrame,
	vodScanLog,
} from "./vod-scan";
import { refreshVods } from "./vods-feed";

export function VodView() {
	const [name] = useSearchParam(scannerSearchParams, "name");
	const scan = useVodScan();

	return (
		<Show
			when={name()}
			fallback={<NotFound>No file was picked.</NotFound>}
			keyed
		>
			{(fileName) => (
				<Show
					when={scan().name === fileName}
					fallback={<StoredVodView name={fileName} />}
				>
					<ScanVodView name={fileName} />
				</Show>
			)}
		</Show>
	);
}

/** The scan running (or finished) this visit. */
function ScanVodView(props: { name: string }) {
	const scan = useVodScan();
	const [telemetryOn] = useSearchParam(scannerSearchParams, "telemetry");
	const debug = useDebug();
	const scanning = () => scan().status === "scanning";

	return (
		<VodSessionView
			name={props.name}
			events={scan().events}
			running={scanning()}
			getFrame={vodScanFrame}
			getScanLog={async () => vodScanLog()}
			status={
				<Switch
					fallback={
						<div class={styles.afterScan}>
							{scan().tookSeconds !== null ? (
								<>
									<StatusPill tone="success">Done</StatusPill>
									<span>Scanned in {Math.round(scan().tookSeconds!)}s</span>
								</>
							) : null}
							{scan().error ? (
								<span class={styles.error}>{scan().error}</span>
							) : null}
						</div>
					}
				>
					<Match when={scan().status === "error"}>
						<div class={styles.errorBox}>
							<p class={styles.error}>{scan().error}</p>
							<label class={styles.fileButton}>
								Try another file
								<input
									type="file"
									accept={VOD_FILE_ACCEPT}
									onChange={(e) => {
										const file = e.currentTarget.files?.[0];
										e.currentTarget.value = "";
										if (file) {
											void startVodScan(file, { telemetry: telemetryOn() });
										}
									}}
								/>
							</label>
						</div>
					</Match>
					<Match when={scanning()}>
						<ScanWorkers events={scan().events}>
							{scan().error ? (
								<div class={styles.error}>{scan().error}</div>
							) : null}
						</ScanWorkers>
					</Match>
				</Switch>
			}
			telemetry={
				<Show when={debug() && telemetryOn()}>
					<ScanTelemetryPanel />
				</Show>
			}
		/>
	);
}

function ScanTelemetryPanel() {
	const progress = useVodScanProgress();
	return (
		<Show when={progress().telemetry}>
			{(telemetry) => <TelemetryPanel telemetry={telemetry()} />}
		</Show>
	);
}

/** A saved scan reopened from the landing. */
function StoredVodView(props: { name: string }) {
	const stored = useStoredVod(() => props.name);
	return (
		<Switch>
			<Match when={stored().state === "missing"}>
				<NotFound>This VoD is no longer saved.</NotFound>
			</Match>
			<Match
				when={(() => {
					const current = stored();
					return current.state === "ready" ? current : null;
				})()}
			>
				{(ready) => (
					<VodSessionView
						name={props.name}
						events={ready().events}
						running={false}
						getFrame={(event) =>
							event.hasFrame && event.id !== undefined
								? () => loadVodEventFrame(event.id!)
								: undefined
						}
						getScanLog={() => loadVodScanLog(props.name)}
						status={null}
						telemetry={null}
					/>
				)}
			</Match>
		</Switch>
	);
}

function VodSessionView(props: {
	name: string;
	events: ScanEvent[];
	running: boolean;
	getFrame: (event: ScanEvent) => (() => Promise<Blob | undefined>) | undefined;
	getScanLog: GetScanLog;
	status: JSX.Element;
	telemetry: JSX.Element;
}) {
	const [, setParams] = useSearchParamsTyped(scannerSearchParams);
	const clips = useClips();
	const user = useUser();
	const vodClips = () =>
		clips().filter((clip) => isThisVisitsVodClip(clip, props.name));
	const upload = createMemo(() =>
		props.running ? null : sendouUpload(props.events),
	);
	const built = () => cachedBuild(props.events);
	const [isRemovingMusic, setIsRemovingMusic] = createSignal(false);

	const remove = async () => {
		const name = props.name;
		await cancelVodClips();
		await deleteVod(name);
		await deleteVodClips((clip) => isThisVisitsVodClip(clip, name));
		await Promise.all([refreshVods(), refreshClips()]);
		setParams({ view: "home" });
	};

	return (
		<SessionView
			kind="vod"
			built={built()}
			events={props.events}
			originT={0}
			clips={vodClips()}
			clipsTitle="Clips"
			running={props.running}
			getFrame={props.getFrame}
			getScanLog={props.getScanLog}
			emptyText={
				props.running
					? "Games appear here as their results screens are found."
					: "No games were found in this file."
			}
			coachHref={(b) =>
				props.running || isHistoryOnly(b) || b.match.startsAt === null
					? null
					: scannerSearchParams.href(SCANNER_PAGE, {
							view: "coach",
							name: props.name,
							t: Math.floor(b.match.startsAt),
						})
			}
			header={(info) => (
				<SessionHeader
					actions={
						<>
							{!props.running && built().length > 0 ? (
								<LinkButton
									to={scannerSearchParams.href(SCANNER_PAGE, {
										view: "coach",
										name: props.name,
									})}
									size="small"
									icon={<GraduationCap />}
								>
									Coach mode
								</LinkButton>
							) : null}
							<Show when={upload()?.url}>
								{(url) => (
									<Show
										when={user()}
										fallback={
											<LogInPopover>
												<SendouButton
													size="small"
													variant="outlined"
													icon={<Video />}
												>
													Add to VoDs
												</SendouButton>
											</LogInPopover>
										}
									>
										<LinkButton
											to={url()}
											size="small"
											variant="outlined"
											icon={<Video />}
										>
											Add to VoDs
										</LinkButton>
									</Show>
								)}
							</Show>
							{!props.running ? (
								<SendouButton
									size="small"
									variant="outlined"
									icon={<VolumeX />}
									onClick={() => setIsRemovingMusic(true)}
								>
									Remove music
								</SendouButton>
							) : null}
							<ExportMenu
								built={info.built}
								events={props.events}
								source={{ label: props.name, originT: 0 }}
								clipsByMatch={info.clipsByMatch}
								fileBase={props.name.replace(/\.[^.]+$/, "")}
							/>
							{!props.running ? (
								<FormWithConfirm
									dialogHeading={`Delete the scan of "${props.name}"?`}
									description="Its games, frames and clips are removed from this browser. The file itself is untouched."
									onConfirm={() => void remove()}
								>
									<SendouButton
										size="small"
										variant="destructive"
										icon={<Trash2 />}
									>
										Delete
									</SendouButton>
								</FormWithConfirm>
							) : null}
						</>
					}
				>
					<div class={styles.title}>{props.name}</div>
					<Show when={upload()?.problem}>
						{(problem) => (
							<div class={styles.partial}>
								Add to VoDs unavailable: {problem()}
							</div>
						)}
					</Show>
				</SessionHeader>
			)}
		>
			{props.status}
			<Show
				when={!props.running && props.events.length > 0 ? props.name : null}
				keyed
			>
				{(name) => <VodClipsPanel name={name} events={props.events} />}
			</Show>
			{props.telemetry}
			<Show when={isRemovingMusic()}>
				<VodMusicDialog
					name={props.name}
					onClose={() => setIsRemovingMusic(false)}
				/>
			</Show>
		</SessionView>
	);
}

function seconds(ms: number) {
	return `${(ms / 1000).toFixed(1)} s`;
}

function TelemetryPanel(props: { telemetry: ScanTelemetry }) {
	const detectors = () =>
		Object.entries(props.telemetry.detectors).sort(([a], [b]) =>
			a.localeCompare(b),
		);
	const coveredS = () =>
		props.telemetry.activeVideoS + props.telemetry.skimVideoS;
	return (
		<details class={styles.telemetry}>
			<summary>
				telemetry · analyzed {props.telemetry.analyzedFrames}/
				{props.telemetry.decodedFrames} decoded frames
				{props.telemetry.undecodedFrames > 0
					? ` (${props.telemetry.undecodedFrames} samples left undecoded)`
					: null}
				{coveredS() > 0
					? ` · skimmed ${formatTime(props.telemetry.skimVideoS)} of ${formatTime(coveredS())}`
					: null}
				{props.telemetry.wallMs > 0
					? ` · ${formatTime(props.telemetry.wallMs / 1000)} cpu`
					: null}
				{props.telemetry.gpuScans > 0
					? ` · WebGPU in ${props.telemetry.gpuScans} workers, ${formatTime(props.telemetry.gpuWaitMs / 1000)} waited`
					: null}
				{props.telemetry.readbacks > 0
					? ` · ${props.telemetry.readbacks} frames read back (${props.telemetry.gateReads} as gate ROIs, ${props.telemetry.gateReadsWhole} of them then whole) in ${seconds(props.telemetry.readbackMs)}, ${seconds(props.telemetry.readbackWaitMs)} waited on readback, ${seconds(props.telemetry.decodeWaitMs)} on decode`
					: null}
			</summary>
			<table>
				<thead>
					<tr>
						<th>detector</th>
						<th>checks</th>
						<th>gate pass</th>
						<th>gate ms</th>
						<th>parses</th>
						<th>parse ms</th>
						<th>suppressed</th>
					</tr>
				</thead>
				<tbody>
					<For each={detectors()} keyed={([id]) => id}>
						{(entry) => (
							<tr>
								<td>{entry()[0]}</td>
								<td>{entry()[1].checks}</td>
								<td>{entry()[1].gatePasses}</td>
								<td>{Math.round(entry()[1].gateMs)}</td>
								<td>{entry()[1].parses}</td>
								<td>{Math.round(entry()[1].parseMs)}</td>
								<td>{entry()[1].suppressedParses}</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</details>
	);
}
