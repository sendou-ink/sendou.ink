/**
 * The header's scanner panel, drawn from a `ScannerActivityState`. Mounted
 * only while the popover is open, so the preview video and the elapsed-time
 * tick cost nothing the rest of the time.
 */
import clsx from "clsx";
import {
	createEffect,
	createSignal,
	Match,
	onSettled,
	Show,
	Switch,
} from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { Spinner } from "~/components/elements/Spinner";
import { Image, ModeImage, StageImage } from "~/components/Image";
import { Play, RadioTower, RotateCcw, Square } from "~/components/icons/lucide";
import { ActivityBadge, RecDot } from "~/components/layout/ActivityButton";
import {
	ActivityPanel,
	ActivityPanelControls,
	ActivityPanelHeader,
} from "~/components/layout/ActivityPanel";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { navIconUrl, SCANNER_PAGE } from "~/utils/urls";
import type {
	ScannerActivityActions,
	ScannerActivityState,
} from "../scanner-activity";
import { scannerSearchParams } from "../scanner-search-params";
import styles from "./ScannerActivityPanel.module.css";

export function ScannerActivityPanel(props: {
	activity: ScannerActivityState;
	actions: ScannerActivityActions;
}) {
	const isCapturing = () =>
		props.activity.status === "running" || props.activity.status === "starting";

	return (
		<ActivityPanel>
			<ActivityPanelHeader
				icon={
					props.activity.status === "error" ? undefined : (
						<RecDot stopped={!isCapturing()} />
					)
				}
				title={
					props.activity.status === "running"
						? "Capturing"
						: props.activity.status === "starting"
							? "Starting capture…"
							: props.activity.status === "error"
								? "Capture stopped"
								: "Not capturing"
				}
				titleClassName={clsx(props.activity.status === "error" && "text-error")}
				subtitle={props.activity.sourceName}
				end={
					props.activity.status === "running" &&
					props.activity.since !== null ? (
						<Elapsed since={props.activity.since} />
					) : props.activity.status === "starting" ? (
						<Spinner class={styles.spinner} />
					) : props.activity.status === "error" ? (
						<span class={styles.errorBadge}>
							<ActivityBadge kind="error" />
						</span>
					) : null
				}
			/>
			<Show
				when={
					props.activity.status === "running" ? props.activity.stream : null
				}
			>
				{(stream) => <Preview stream={stream()} />}
			</Show>
			<StatusBlock activity={props.activity} />
			<Show
				when={props.activity.broadcast?.error ? props.activity.broadcast : null}
			>
				{(broadcast) => (
					<BroadcastLinkError
						slug={broadcast().slug}
						error={broadcast().error ?? ""}
					/>
				)}
			</Show>
			<Show when={props.activity.stats}>
				{(stats) => (
					<dl class={styles.stats}>
						<div>
							<dt>Games</dt>
							<dd>{stats().games}</dd>
						</div>
						<div>
							<dt>Uploaded</dt>
							<dd>
								{stats().uploaded}/{stats().games}
							</dd>
						</div>
						<div>
							<dt>Clips</dt>
							<dd>{stats().clips}</dd>
						</div>
					</dl>
				)}
			</Show>
			<ActivityPanelControls class={styles.controls}>
				<LinkButton
					to={scannerSearchParams.href(SCANNER_PAGE, {
						view: isCapturing() ? "live" : "home",
					})}
					size="small"
					variant="outlined"
					icon={<Image path={navIconUrl("scanner")} size={16} alt="" />}
				>
					Open scanner
				</LinkButton>
				<Switch
					fallback={
						<SendouButton
							size="small"
							icon={<Play />}
							onClick={() => props.actions.start()}
						>
							Start
						</SendouButton>
					}
				>
					<Match when={props.activity.status === "error"}>
						<SendouButton
							size="small"
							icon={<RotateCcw />}
							onClick={() => props.actions.start()}
						>
							Restart
						</SendouButton>
					</Match>
					<Match when={isCapturing()}>
						<SendouButton
							size="small"
							variant="outlined-destructive"
							icon={<Square />}
							onClick={() => props.actions.stop()}
						>
							Stop
						</SendouButton>
					</Match>
				</Switch>
			</ActivityPanelControls>
		</ActivityPanel>
	);
}

function StatusBlock(props: { activity: ScannerActivityState }) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<Switch
			fallback={
				<div class={[styles.block, "text-lighter"]}>
					Waiting for a game to start…
				</div>
			}
		>
			<Match when={props.activity.status === "error"}>
				<span class="text-xs text-error">{props.activity.error}</span>
			</Match>
			<Match when={props.activity.status === "idle"}>
				<span class="text-xs text-lighter">
					Reads your games off the capture source picked on the scanner page
				</span>
			</Match>
			<Match when={props.activity.status === "starting"}>{null}</Match>
			<Match when={props.activity.game}>
				{(game) => (
					<div class={styles.block}>
						{game().stageId !== null ? (
							<StageImage
								stageId={game().stageId!}
								width={64}
								class="rounded-sm"
							/>
						) : null}
						<div class={styles.gameText}>
							<span class="text-xs font-semi-bold stack horizontal xs items-center">
								{game().mode ? (
									<ModeImage mode={game().mode!} size={16} />
								) : null}
								{game().stageId !== null
									? t(`game-misc:STAGE_${game().stageId!}`)
									: "In game"}
							</span>
							<span class="text-xxs text-lighter">
								{game().score
									? `In game · ${game().score![0]} – ${game().score![1]}`
									: "In game"}
							</span>
						</div>
					</div>
				)}
			</Match>
			<Match when={props.activity.uploadingCount > 0}>
				<div class={styles.block}>
					<Spinner class={styles.spinner} />
					Uploading {props.activity.uploadingCount}{" "}
					{props.activity.uploadingCount === 1 ? "game" : "games"}…
				</div>
			</Match>
		</Switch>
	);
}

/** The followed broadcast shows only when something went wrong with it, the broadcast's dashboard tells the rest. */
function BroadcastLinkError(props: { slug: string; error: string }) {
	return (
		<div class={styles.broadcast}>
			<RadioTower size={16} class={styles.broadcastIcon} />
			<div class={styles.gameText}>
				<span class="text-xs font-semi-bold">Broadcast {props.slug}</span>
				<span class="text-xxs text-error">{props.error}</span>
			</div>
		</div>
	);
}

function Preview(props: { stream: MediaStream }) {
	let video!: HTMLVideoElement;

	createEffect(
		() => props.stream,
		(stream) => {
			if (video.srcObject !== stream) video.srcObject = stream;
		},
	);

	return (
		<video ref={video} class={styles.preview} muted playsinline autoplay />
	);
}

function Elapsed(props: { since: number }) {
	const [now, setNow] = createSignal(Temporal.Now.instant().epochMilliseconds);

	onSettled(() => {
		const timer = setInterval(
			() => setNow(Temporal.Now.instant().epochMilliseconds),
			1000,
		);
		return () => clearInterval(timer);
	});

	const seconds = () => Math.max(0, Math.floor((now() - props.since) / 1000));
	const hours = () => Math.floor(seconds() / 3600);
	const minutes = () => Math.floor((seconds() % 3600) / 60);
	const pad = (value: number) => String(value).padStart(2, "0");

	return (
		<span class={styles.elapsed}>
			{hours()}:{pad(minutes())}:{pad(seconds() % 60)}
		</span>
	);
}
