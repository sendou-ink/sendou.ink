import { type RouteProps, revalidate, useNavigate } from "@solidjs/router";
import { dynamic, type JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	For,
	Match,
	onFlush,
	onSettled,
	Show,
	Switch,
	useContext,
} from "solid-js";
import { Alert } from "~/components/Alert";
import {
	announcements,
	createDndAccessibility,
	IDLE_SORTABLE_TRANSITION,
	type Point,
	SORT_TRANSITION,
	sortableAttributes,
	trackPointerDrag,
	transformToString,
} from "~/components/DragAndDrop";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { InfoPopover } from "~/components/InfoPopover";
import { InviteLinkInput } from "~/components/InviteLinkInput";
import {
	ArrowLeftRight,
	Brush,
	Cable,
	CircleCheck,
	CircleDashed,
	EyeOff,
	Gamepad2,
	Hand,
	KeyRound,
	type LucideIcon,
	Monitor,
	MonitorOff,
	MonitorUp,
	Music,
	Palette,
	Pause,
	Play,
	Plus,
	RefreshCw,
	ScanEye,
	SkipForward,
	SquareArrowOutUpRight,
	TriangleAlert,
	Tv,
	X,
} from "~/components/icons/lucide";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import {
	BROADCAST_INK_COLORS,
	BROADCAST_REHEARSE_MESSAGE,
	BROADCAST_TRANSITIONS,
} from "~/features/broadcast/broadcast-constants";
import {
	type BroadcastConnection,
	useBroadcastStream,
	useClipSender,
	useServerNow,
} from "~/features/broadcast/broadcast-hooks";
import { useMusicLibrary } from "~/features/broadcast/broadcast-music-hooks";
import type {
	BroadcastAdvance,
	BroadcastChannel,
	BroadcastMatch,
	BroadcastObsAudio,
	BroadcastView,
} from "~/features/broadcast/broadcast-types";
import {
	broadcastDashboardPage,
	broadcastDesignPage,
	broadcastOverlayPage,
	broadcastProgramPage,
	broadcastSignalUrl,
	broadcastStreamUrl,
} from "~/features/broadcast/broadcast-urls";
import {
	formatClock,
	gameInk,
	inkColorVars,
	type MatchSide,
	matchSides,
	viewState,
} from "~/features/broadcast/broadcast-utils";
import { BroadcastPreview } from "~/features/broadcast/components/BroadcastPreview";
import * as AudioFeeds from "~/features/broadcast/core/AudioFeeds";
import type * as ClipTransfer from "~/features/broadcast/core/ClipTransfer";
import * as Producer from "~/features/broadcast/core/Producer";
import { useCapturedBefore } from "~/features/scanner/scanner-activity";
import type { ScannerClip } from "~/features/scanner/store/clips";
import { useTournament } from "~/features/tournament/tournament-context";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import * as streamQueueMutations from "~/features/tournament-stream-queue/api/tournament-stream-queue-mutations";
import { StreamQueueDialog } from "~/features/tournament-stream-queue/components/StreamQueueDialog";
import { SendouForm } from "~/form/SendouForm";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import { StreamDeckKeys } from "~/modules/stream-deck/components/StreamDeckKeys";
import { StreamDeckSetup } from "~/modules/stream-deck/components/StreamDeckSetup";
import type * as StreamDeck from "~/modules/stream-deck/stream-deck";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	BROADCAST_OVERLAYS_DOC_LINK,
	SCANNER_PAGE,
	tournamentAdminPage,
	tournamentMatchPage,
} from "~/utils/urls";
import { whenAttached } from "~/utils/when-attached";
import * as mutations from "../api/broadcast-cast-mutations";
import type {
	BroadcastDashboardData,
	BroadcastOwnProgramData,
} from "../api/broadcast-cast-queries";
import * as queries from "../api/broadcast-cast-queries";
import {
	broadcastClipTitle,
	useClipSources,
	useScannerClips,
} from "../broadcast-cast-clips";
import {
	BROADCAST_DASHBOARD_TABS,
	BROADCAST_OBS_WEBSOCKET_DEFAULT_PORT,
	BROADCAST_SCENE_DURATIONS_MS,
	CAST_PRODUCER_RULES,
} from "../broadcast-cast-constants";
import {
	CastChannelContext,
	useCastChannel,
	useCastMutation,
	useStreamDeckFaces,
} from "../broadcast-cast-hooks";
import { ADVANCE_ICONS, SCENE_ICONS } from "../broadcast-cast-icons";
import {
	broadcastCastersFormSchema,
	broadcastHeadlineFormSchema,
	broadcastNowPlayingFormSchema,
	broadcastObsAudioFormSchema,
} from "../broadcast-cast-schemas";
import { broadcastDashboardSearchParams } from "../broadcast-cast-search-params";
import type {
	BroadcastBracketSide,
	BroadcastBracketSideFocus,
	CastBroadcastState,
	CastProducerState,
	CastScene,
} from "../broadcast-cast-types";
import { castersOnFeed, needsFeaturedMatch } from "../broadcast-cast-utils";
import { CasterFeedsHealth, CasterMixer } from "../components/CasterMixer";
import { ClipPicker } from "../components/ClipPicker";
import { MusicControls, MusicLibraryPanel } from "../components/MusicDashboard";
import { ObsCaptureCardField } from "../components/ObsCaptureCardField";
import { ScenePicker, useSceneHotkeys } from "../components/ScenePicker";
import { SetSceneButton } from "../components/SetSceneButton";
import { TakeButton, takeFields, useTakePress } from "../components/TakeButton";
import * as BracketFocus from "../core/BracketFocus";
import * as CastChannel from "../core/CastChannel";
import * as CastStreamDeck from "../core/CastStreamDeck";
import * as CastTake from "../core/CastTake";
import * as TeamShowcase from "../core/TeamShowcase";
import styles from "./to.$id.broadcast.$channel.module.css";

const QUEUE_DRAG_DISTANCE_PX = 5;
export const handle: SendouRouteHandle = {
	i18n: ["broadcast", "q"],
	showScanner: true,
};

type DashboardTab = (typeof BROADCAST_DASHBOARD_TABS)[number];

const TAB_ICONS: Record<DashboardTab, LucideIcon> = {
	setup: Cable,
	music: Music,
	theme: Palette,
};

/** The dashboard's data and the producer's own OBS URL, for its components. */
const BroadcastDashboardContext = createContext<{
	data: Accessor<BroadcastDashboardData>;
	program: Accessor<BroadcastOwnProgramData>;
}>();

export default function BroadcastDashboardPage(
	props: RouteProps<"/to/:id/broadcast/:channel">,
) {
	const tournament = useTournament();
	const data = createMemo(() =>
		queries.broadcastDashboard(props.params.id, props.params.channel),
	);
	const program = createMemo(() =>
		queries.broadcastOwnProgram(props.params.id, props.params.channel),
	);

	// remounts per channel so a switch doesn't carry the previous channel's stream, selection and clips over
	return (
		<BroadcastDashboardContext value={{ data, program }}>
			<CastChannelContext
				value={() => ({
					tournamentId: tournament().ctx.id,
					channel: data().channel.slug,
				})}
			>
				<Show when={data().channel.slug} keyed>
					{(_slug) => <BroadcastDashboard />}
				</Show>
			</CastChannelContext>
		</BroadcastDashboardContext>
	);
}

/** The dashboard's data (`queries.broadcastDashboard`), an accessor. */
function useDashboardData() {
	return useContext(BroadcastDashboardContext)!.data;
}

/**
 * Control panel of one broadcast: the live and the staged ("next") overlay side by side, Take puts next on air.
 * Left of Take is what is on air, right of it what goes on air next: the queue and the selected item's scene.
 * Under them the show settings set up OBS and the scanner, and theme the overlays.
 */
function BroadcastDashboard() {
	const { t } = useTranslation(["broadcast"]);
	const tournament = useTournament();
	const data = useDashboardData();
	const pageArgs = () => ({
		tournamentId: tournament().ctx.id,
		slug: data().channel.slug,
	});
	const channels = () => CastChannel.list(tournament().ctx.castAccounts);
	const feedStore = AudioFeeds.createStore();
	const musicLibrary = useMusicLibrary();
	const { state, connection, isConnected, isOutdated, clockOffsetMs } =
		useBroadcastStream({
			url: () => broadcastStreamUrl({ ...pageArgs(), role: "dashboard" }),
			initialState: () => data().state as CastBroadcastState,
			onMessage: (message) => clipSender.onMessage(message),
		});
	const capturedBefore = useCapturedBefore();
	const scannerClips = useScannerClips(() =>
		capturedBefore() ? pageArgs() : null,
	);
	// only the browser running the scanner has its clips, the dashboards elsewhere send none
	const isClipSender = () => scannerClips().length > 0;
	const clipSources = useClipSources(state, scannerClips);
	const clipSender = useClipSender({
		signalUrl: () => broadcastSignalUrl(pageArgs()),
		clips: () => [...clipSources(), ...musicLibrary.files()],
		onFeeds: feedStore.report,
	});
	let nextPreview: HTMLIFrameElement | undefined;
	let mixer: HTMLElement | undefined;
	let settings: HTMLDivElement | undefined;
	useRevalidateOnFeaturedMatchChange(() => state().match?.id ?? null);
	const now = useServerNow(clockOffsetMs);
	const [tab, setTab] = useSearchParam(broadcastDashboardSearchParams, "tab");
	const [selectedItemId, setSelectedItemId] = createSignal<number | null>(null);
	const staged = () => Producer.stagedItems(state());
	// an item gone on air leaves the staged one selected
	const selected = createMemo<CastProducerState>((previous) => {
		const isBeingQueued = (selectedItemId() ?? 0) > state().lastItemId;
		const shownItemId = isBeingQueued ? previous?.id : selectedItemId();

		return staged().find((item) => item.id === shownItemId) ?? state().next;
	});
	const take = () => CastTake.status({ state: state(), now: now() });
	// what the dashboard shows may not be what is on air, so nothing is put on air from it
	const canControl = () => isConnected() && !isOutdated();
	// elsewhere the OBS sources get the clips from the scanner's browser, out of this dashboard's sight
	const isClipOnSources = (clipId: string) =>
		!isClipSender() || isOnEverySource(clipSender.statuses(), clipId);
	const setScene = useCastMutation(mutations.setScene);
	const takeNext = useCastMutation(mutations.take);
	const addToQueue = useCastMutation(mutations.addToQueue);
	const setAdvance = useCastMutation(mutations.setAdvance);
	useSceneHotkeys({
		selected: () => selected().scene,
		isDisabled: (scene) => isSceneMissingMatch(state(), scene),
		onSelect: (scene) => setScene({ itemId: selected().id, scene }),
	});
	const pressTake = useTakePress({ state, clockOffsetMs });
	const streamDeckKeys = () =>
		CastStreamDeck.keys({ state: state(), selected: selected(), now: now() });
	const streamDeckFaces = useStreamDeckFaces(streamDeckKeys);

	const pressStreamDeckKey = (key: CastStreamDeck.Key) => {
		if (key.isDisabled) return;

		switch (key.type) {
			case "scene":
				if (key.scene !== selected().scene) {
					setScene({
						itemId: selected().id,
						scene: key.scene,
					});
				}
				return;
			case "take":
				if (canControl() && pressTake()) {
					takeNext(takeFields(state()));
				}
				return;
			case "queueItem":
				if (key.nextItemId === null) {
					// the item queued gets the id after the last one given
					const queuedItemId = state().lastItemId + 1;
					onFlush(() => setSelectedItemId(queuedItemId));
					addToQueue({});
				} else {
					setSelectedItemId(key.nextItemId);
				}
				return;
			case "advance":
				setAdvance({
					itemId: key.itemId,
					advance: key.nextAdvance,
				});
				return;
		}
	};

	const rehearse = () =>
		nextPreview?.contentWindow?.postMessage(
			BROADCAST_REHEARSE_MESSAGE,
			window.location.origin,
		);

	const showTab = (shown: DashboardTab) => {
		setTab(shown);
		settings?.scrollIntoView({ behavior: "smooth" });
	};
	const showSetup = () => showTab("setup");

	return (
		<div class={["stack lg", styles.dashboard]}>
			<StreamDeckKeys
				faces={streamDeckFaces()}
				onPress={(keyIndex) => pressStreamDeckKey(streamDeckKeys()[keyIndex])}
			/>
			<ConnectionBanner connection={connection()} isOutdated={isOutdated()} />
			<header class={["stack sm", styles.header]}>
				<div class={styles.headerRow}>
					<div class={styles.headerTitle}>
						<div class="stack horizontal md items-center flex-wrap">
							<h1 class="text-lg">
								{channels().length > 1
									? t("broadcast:title")
									: `${t("broadcast:title")} · ${data().channel.name}`}
							</h1>
							<ChannelSwitcher channels={channels()} />
						</div>
						<div class={styles.statusIcons}>
							<Health
								state={state()}
								isStale={connection().status === "lost"}
								onClick={showSetup}
							/>
							<ScannerHealth
								state={state()}
								isStale={connection().status === "lost"}
								onClick={showSetup}
							/>
							<CasterFeedsHealth
								casters={state().casters}
								feedStore={feedStore}
								onClick={() =>
									mixer?.scrollIntoView({
										behavior: "smooth",
										block: "center",
									})
								}
							/>
						</div>
					</div>
					<FeaturedMatch state={state()} />
				</div>
				<FeaturedMatchAlerts state={state()} />
			</header>

			<div class={styles.switcher}>
				<section class={[styles.switcherView, styles.liveView]}>
					<ViewHeader
						view="live"
						state={state()}
						lastHeardAt={
							connection().status === "lost"
								? (
										connection() as Extract<
											BroadcastConnection,
											{ status: "lost" }
										>
									).lastHeardAt
								: null
						}
					/>
					<BroadcastPreview
						src={broadcastOverlayPage({
							...pageArgs(),
							view: "live",
							preview: true,
						})}
						title={t("broadcast:dashboard.live")}
					/>
					<div class="stack md">
						<LiveTimer
							state={state()}
							now={now()}
							isTimed={take().remainingMs !== null}
						/>
						<OnAirControls state={state()} isDisabled={!canControl()} />
						<CasterMixer
							ref={(element) => {
								mixer = element;
							}}
							casters={state().casters}
							areCastersMuted={state().settings.areCastersMuted}
							feedStore={feedStore}
						/>
						<MusicControls
							music={state().music}
							library={musicLibrary}
							hasCasters={castersOnFeed(state().casters).length > 0}
							now={now()}
							onShowLibrary={() => showTab("music")}
						/>
						<ShowInfo
							state={state()}
							showsNowPlaying={
								!state().music && musicLibrary.tracks()?.length === 0
							}
						/>
					</div>
				</section>

				<div class={styles.takeColumn}>
					<TakeButton
						state={state()}
						canTake={take().canTake && canControl()}
						onPress={pressTake}
						class={styles.take}
					/>
					<AutoTake state={state()} take={take()} isDisabled={!canControl()} />
					<SendouButton
						size="small"
						variant="minimal"
						icon={<Play />}
						onClick={rehearse}
						title={t("broadcast:dashboard.rehearseHint")}
						testId="broadcast-rehearse-button"
					>
						{t("broadcast:dashboard.rehearse")}
					</SendouButton>
				</div>

				<section class={[styles.switcherView, styles.nextView]}>
					<ViewHeader
						view="next"
						state={state()}
						isImminent={take().isImminent}
					/>
					<BroadcastPreview
						iframeRef={(element) => {
							nextPreview = element;
						}}
						src={broadcastOverlayPage({
							...pageArgs(),
							view: "next",
							preview: true,
						})}
						title={t("broadcast:dashboard.next")}
					/>
					<div class={styles.staging}>
						<Queue
							state={state()}
							selected={selected()}
							onSelect={setSelectedItemId}
							isClipOnSources={isClipOnSources}
						/>
						<SceneEditor
							state={state()}
							selected={selected()}
							scannerClips={isClipSender() ? scannerClips() : null}
						/>
					</div>
				</section>
			</div>

			<div
				ref={(element) => {
					settings = element;
				}}
				class={styles.settings}
			>
				<SendouTabs
					selectedKey={tab()}
					onSelectionChange={(key) => setTab(key as DashboardTab)}
				>
					<SendouTabList>
						{BROADCAST_DASHBOARD_TABS.map((dashboardTab) => {
							const Icon = TAB_ICONS[dashboardTab];

							return (
								<SendouTab
									id={dashboardTab}
									icon={<Icon />}
									alert={
										dashboardTab === "setup" && state().health.sources === 0
									}
								>
									{t(`broadcast:dashboard.tab.${dashboardTab}`)}
								</SendouTab>
							);
						})}
					</SendouTabList>
					<SendouTabPanel id="setup">
						<Setup
							state={state()}
							program={useContext(BroadcastDashboardContext)!.program()}
							statuses={clipSender.statuses()}
							streamDeckFaces={streamDeckFaces()}
						/>
					</SendouTabPanel>
					<SendouTabPanel id="music">
						<MusicLibraryPanel music={state().music} library={musicLibrary} />
					</SendouTabPanel>
					<SendouTabPanel id="theme">
						<Theme
							state={state()}
							designUrl={broadcastDesignPage(pageArgs())}
						/>
					</SendouTabPanel>
				</SendouTabs>
			</div>
		</div>
	);
}

/** Switches to the dashboard of another of the tournament's cast channels, organizers can also add channels. */
function ChannelSwitcher(props: { channels: BroadcastChannel[] }) {
	const { t } = useTranslation(["broadcast"]);
	const tournament = useTournament();
	const user = useUser();
	const data = useDashboardData();
	const navigate = useNavigate();
	const canAddChannel = () =>
		tournament().isOrganizer(user()) && !tournament().ctx.isFinalized;

	return (
		<div class="stack horizontal sm items-center flex-wrap">
			{props.channels.length > 1 ? (
				<SendouChipRadioGroup aria-label={t("broadcast:dashboard.channel")}>
					<For each={props.channels} keyed={(channel) => channel.slug}>
						{(channel) => (
							<SendouChipRadio
								name="broadcast-channel"
								value={channel().slug}
								checked={channel().slug === data().channel.slug}
								onChange={() =>
									navigate(
										broadcastDashboardPage({
											tournamentId: tournament().ctx.id,
											slug: channel().slug,
										}),
									)
								}
							>
								{channel().name}
							</SendouChipRadio>
						)}
					</For>
				</SendouChipRadioGroup>
			) : null}
			{canAddChannel() ? (
				<LinkButton
					to={`${tournamentAdminPage(tournament().ctx.id)}/stream`}
					size="small"
					variant="minimal"
					icon={<Plus />}
				>
					{t("broadcast:addChannel")}
				</LinkButton>
			) : null}
		</div>
	);
}

/** The chat of the featured match comes from a query, so it reloads as another match gets featured. */
function useRevalidateOnFeaturedMatchChange(
	featuredMatchId: Accessor<number | null>,
) {
	const data = useDashboardData();
	const isStale = createMemo(
		() => featuredMatchId() !== data().featuredMatchId,
	);

	createEffect(isStale, (stale) => {
		if (stale) {
			void revalidate([
				queries.broadcastDashboard.key,
				queries.broadcastChatRooms.key,
			]);
		}
	});
}

/**
 * Banner over the page while the stream is down (what the dashboard shows may be out of date, the overlays keep their
 * scene), or while this page's code is older than the server's. Fixed, so it shows up without moving what is under
 * the pointer.
 */
function ConnectionBanner(props: {
	connection: BroadcastConnection;
	isOutdated: boolean;
}) {
	const { t } = useTranslation(["broadcast"]);
	const lost = () =>
		props.connection.status === "lost" ? props.connection : null;

	return (
		<Switch>
			<Match when={props.isOutdated}>
				<div class={styles.connectionBanner} role="status">
					<Alert
						variation="WARNING"
						alertClassName={styles.alert}
						action={
							<SendouButton
								size="small"
								icon={<RefreshCw />}
								onClick={() => window.location.reload()}
							>
								{t("broadcast:dashboard.connection.refresh")}
							</SendouButton>
						}
					>
						{t("broadcast:dashboard.connection.outdated")}
					</Alert>
				</div>
			</Match>
			<Match when={lost()}>
				{(connection) => (
					<div
						class={styles.connectionBanner}
						role="status"
						data-testid="broadcast-connection-banner"
					>
						<Alert variation="WARNING" alertClassName={styles.alert}>
							{connection().isRestarting
								? t("broadcast:dashboard.connection.restarting")
								: t("broadcast:dashboard.health.disconnected")}{" "}
							{t("broadcast:dashboard.connection.showKeepsScene")}
						</Alert>
					</div>
				)}
			</Match>
		</Switch>
	);
}

/**
 * Whether an OBS browser source shows the overlay. Dimmed while the stream is down as the count is of before, the
 * pills staying the same so the controls under them never move.
 */
function Health(props: {
	state: CastBroadcastState;
	isStale: boolean;
	onClick: () => void;
}) {
	const { t } = useTranslation(["broadcast"]);
	const isConnected = () => props.state.health.sources > 0;

	return (
		<StatusIcon
			status={props.isStale ? "stale" : isConnected() ? "ok" : "off"}
			icon={isConnected() ? <Monitor /> : <MonitorOff />}
			label={
				isConnected()
					? t("broadcast:dashboard.health.obsConnected")
					: t("broadcast:dashboard.health.obsNotConnected")
			}
			onClick={props.onClick}
		/>
	);
}

/** Whether a scanner is connected, a warning while a staged item waits for a game none is there to see. */
function ScannerHealth(props: {
	state: CastBroadcastState;
	isStale: boolean;
	onClick: () => void;
}) {
	const { t } = useTranslation(["broadcast"]);
	const isConnected = () => props.state.health.scanners > 0;
	const isWaitedFor = () =>
		Producer.effectiveAdvance(
			CAST_PRODUCER_RULES,
			props.state.live,
			props.state.next,
		) === "game";

	return (
		<StatusIcon
			status={
				props.isStale
					? "stale"
					: isConnected()
						? "ok"
						: isWaitedFor()
							? "warning"
							: "off"
			}
			icon={isConnected() ? <ScanEye /> : <EyeOff />}
			label={
				isConnected()
					? t("broadcast:dashboard.health.scannerConnected")
					: t("broadcast:dashboard.health.noScanner")
			}
			hint={
				!isConnected() && isWaitedFor()
					? t("broadcast:dashboard.noScannerHint")
					: undefined
			}
			onClick={props.onClick}
		/>
	);
}

/**
 * A health status as an icon: green while all is well, muted while not connected (or out of date as the stream is
 * down), yellow when something waits for it. Its label is the tooltip.
 */
function StatusIcon(props: {
	status: "ok" | "off" | "warning" | "stale";
	icon: JSX.Element;
	label: string;
	/** Said after the label in the tooltip. */
	hint?: string;
	onClick: () => void;
}) {
	return (
		<SendouButton
			size="small"
			variant="minimal"
			shape="square"
			icon={props.icon}
			class={styles.statusIcon}
			data-status={props.status}
			aria-label={props.label}
			title={props.hint ? `${props.label}. ${props.hint}` : props.label}
			onClick={() => props.onClick()}
		/>
	);
}

/**
 * The match the channel features with its join info and, under it, the channel's stream queue: the match up next and
 * the Next match button.
 */
function FeaturedMatch(props: { state: CastBroadcastState }) {
	const { t } = useTranslation(["broadcast", "q"]);
	const tournament = useTournament();
	const data = useDashboardData();

	return (
		<Show
			when={props.state.match}
			fallback={
				<div class={styles.featured}>
					<div
						class={[styles.featuredLine, "text-lighter italic"]}
						data-testid="broadcast-no-featured-match"
					>
						<Tv class={styles.featuredIcon} aria-hidden="true" />
						{t("broadcast:dashboard.noFeaturedMatch")}
					</div>
					<div class={styles.featuredLine}>
						<StreamQueueControls state={props.state} />
					</div>
				</div>
			}
		>
			{(match) => {
				const progress = () => match().progress.next;
				const joinInfo = () =>
					data().featuredMatchId === match().id ? data().joinInfo : null;
				const teams = () =>
					`${match().teams[0]?.name ?? t("broadcast:overlay.tbd")} ${progress().scores[0]}–${progress().scores[1]} ${match().teams[1]?.name ?? t("broadcast:overlay.tbd")}`;

				return (
					<div class={styles.featured}>
						<div class={styles.featuredLine}>
							<Tv
								class={styles.featuredIcon}
								aria-label={t("broadcast:dashboard.featuredMatch")}
							/>
							<a
								href={tournamentMatchPage({
									tournamentId: tournament().ctx.id,
									matchId: match().id,
								})}
								class={["font-semi-bold", styles.featuredTeams]}
								title={teams()}
							>
								{teams()}
							</a>
							<Switch>
								<Match when={progress().isOver}>
									<span class={["text-warning", styles.featuredExtra]}>
										· {t("broadcast:dashboard.setFinished")}
									</span>
								</Match>
								<Match when={joinInfo()}>
									{(shownJoinInfo) => (
										<span class={styles.featuredExtra}>
											<span class="text-lighter">· {t("q:match.pool")}</span>{" "}
											<span class="font-semi-bold">{shownJoinInfo().pool}</span>{" "}
											<span class="text-lighter">
												{t("q:match.password.short")}
											</span>{" "}
											<span class="font-semi-bold">{shownJoinInfo().pass}</span>
										</span>
									)}
								</Match>
							</Switch>
						</div>
						<div class={styles.featuredLine}>
							<StreamQueueControls state={props.state} />
						</div>
					</div>
				);
			}}
		</Show>
	);
}

/** Warnings about the featured match under the header: teams that haven't picked a roster. */
function FeaturedMatchAlerts(props: { state: CastBroadcastState }) {
	const { t } = useTranslation(["broadcast"]);

	const teamsWithoutRoster = () => {
		const match = props.state.match;
		if (!match || match.progress.next.isOver) return [];

		return match.teams.flatMap((team) =>
			team && !team.hasPickedRoster ? [team] : [],
		);
	};

	return (
		<For each={teamsWithoutRoster()} keyed={(team) => team.id}>
			{(team) => (
				<Alert variation="WARNING" alertClassName={styles.alert}>
					{t("broadcast:dashboard.rosterNotPicked", {
						team: team().name,
						memberCount: team().players.length,
					})}
				</Alert>
			)}
		</For>
	);
}

/**
 * The channel's stream queue next to the featured match: the match Next match puts on stream, opening the queue in a
 * dialog, and the Next match button (the stream station instead, when one plays the queue and puts its matches on
 * stream). Left out once the tournament is finalized, its queues can't be changed anymore.
 */
function StreamQueueControls(props: { state: CastBroadcastState }) {
	const { t } = useTranslation(["broadcast", "tournament"]);
	const tournament = useTournament();
	const data = useDashboardData();
	const nextMatch = useMutation(streamQueueMutations.nextMatch);
	const queue = () => props.state.streamQueue;
	const queuedAfterUpNext = () => queue().queuedCount - 1;
	const blockedReason = () => {
		const reason = queue().nextBlockedReason;

		return reason && reason !== "EMPTY" ? reason : null;
	};

	return (
		<Show when={!tournament().ctx.isFinalized}>
			<div class={styles.queueControls} data-testid="broadcast-up-next">
				<StreamQueueDialog channel={data().channel}>
					<Show
						when={queue().upNext}
						fallback={t("tournament:streamQueue.title")}
					>
						{(upNext) => (
							<>
								<span class="text-lighter">
									{t("broadcast:dashboard.upNext")}:
								</span>{" "}
								<UpNextTeam team={upNext().teams[0] ?? null} />{" "}
								<span class="text-lighter">{t("tournament:team.vs")}</span>{" "}
								<UpNextTeam team={upNext().teams[1] ?? null} />
							</>
						)}
					</Show>
					{queue().upNext && queuedAfterUpNext() > 0 ? (
						<span class={styles.queuedMore}>+{queuedAfterUpNext()}</span>
					) : !queue().upNext && queue().queuedCount > 0 ? (
						<span class={styles.queuedMore}>{queue().queuedCount}</span>
					) : null}
				</StreamQueueDialog>
				<span class={styles.queueControlsDivider} aria-hidden="true" />
				<Switch
					fallback={
						<SendouPopover
							trigger={
								<SendouButton
									size="small"
									variant="minimal"
									icon={<SkipForward />}
									testId="broadcast-next-match-button"
								>
									{t("tournament:streamQueue.next")}
								</SendouButton>
							}
						>
							<p
								class={styles.nextBlockedInfo}
								data-testid="broadcast-next-match-blocked-info"
							>
								<Show
									when={blockedReason()}
									fallback={t("broadcast:dashboard.nothingQueued")}
								>
									{(reason) =>
										t(
											`tournament:streamQueue.nextBlocked.${reason() as NonNullable<ReturnType<typeof blockedReason>>}`,
										)
									}
								</Show>
							</p>
						</SendouPopover>
					}
				>
					<Match when={queue().stationName}>
						{(stationName) => (
							<SendouPopover
								trigger={
									<SendouButton
										size="small"
										variant="minimal"
										icon={<Gamepad2 />}
										testId="broadcast-stream-station-button"
									>
										{stationName()}
									</SendouButton>
								}
							>
								<p
									class={styles.nextBlockedInfo}
									data-testid="broadcast-stream-station-info"
								>
									{t("tournament:streamQueue.playedOn", {
										station: stationName(),
									})}
								</p>
							</SendouPopover>
						)}
					</Match>
					<Match when={!queue().nextBlockedReason && queue().upNext}>
						{(upNext) => (
							<SendouButton
								size="small"
								variant="minimal"
								icon={<SkipForward />}
								isPending={nextMatch.pending()}
								onClick={() =>
									void nextMatch({
										tournamentId: tournament().ctx.id,
										channel: {
											platform: data().channel.platform,
											account: data().channel.account,
										},
										matchId: upNext().id,
									})
								}
								testId="broadcast-next-match-button"
							>
								{t("tournament:streamQueue.next")}
							</SendouButton>
						)}
					</Match>
				</Switch>
			</div>
		</Show>
	);
}

function UpNextTeam(props: {
	team: NonNullable<
		CastBroadcastState["streamQueue"]["upNext"]
	>["teams"][number];
}) {
	const { t } = useTranslation(["broadcast", "tournament"]);

	return (
		<Show when={props.team} fallback={t("broadcast:overlay.tbd")}>
			{(team) => (
				<span
					class={{ [styles.estimatedTeam]: team().isEstimate }}
					title={
						team().isEstimate
							? t("tournament:streamQueue.estimatedTeam")
							: undefined
					}
				>
					{team().name}
				</span>
			)}
		</Show>
	);
}

/** Changes to what is on air that apply right away, without a Take. */
function OnAirControls(props: {
	state: CastBroadcastState;
	isDisabled: boolean;
}) {
	const onAir = () => viewState(props.state, "live");

	return (
		<Show when={onAir().match}>
			{(match) => (
				<div class={styles.onAir}>
					<InkColors
						state={onAir()}
						match={match()}
						isDisabled={props.isDisabled}
					/>
					<ResultsNotOnAir
						match={match()}
						isFeatured={props.state.onAirMatch === null}
						isDisabled={props.isDisabled}
					/>
				</div>
			)}
		</Show>
	);
}

/**
 * What every scene shares, on air as soon as it's saved. The now playing text is for music played some other way,
 * e.g. on the producer's computer, so it's left out while this browser has music to play from the dashboard.
 */
function ShowInfo(props: {
	state: CastBroadcastState;
	showsNowPlaying: boolean;
}) {
	return (
		<div class={styles.onAir}>
			<HeadlineForm headline={props.state.settings.headline} />
			{props.showsNowPlaying ? (
				<NowPlayingForm nowPlaying={props.state.settings.nowPlaying} />
			) : null}
		</div>
	);
}

function InkColors(props: {
	state: CastBroadcastState;
	match: BroadcastMatch;
	isDisabled: boolean;
}) {
	const { t } = useTranslation(["broadcast"]);
	const ink = () => gameInk(props.state, "live");
	const colors = () => inkColorVars(ink());
	const sides = () => matchSides(props.match, "live", props.state);
	const gameOnAir = () => ({
		matchId: props.match.id,
		resultCount: props.match.progress.live.resultCount,
	});
	const setSwapSides = useCastMutation(mutations.setSwapSides);
	const setInk = useCastMutation(mutations.setInk);

	return (
		<div class="stack sm">
			<div class={styles.inkTeams}>
				<InkTeam side={sides()[0]} colors={colors()} />
				<SendouButton
					variant="outlined"
					size="miniscule"
					icon={<ArrowLeftRight />}
					isDisabled={props.isDisabled}
					isPending={setSwapSides.pending()}
					testId="broadcast-swap-sides"
					onClick={() =>
						void setSwapSides({
							swapSides: !props.state.swapSides,
							matchId: props.match.id,
						})
					}
				>
					{t("broadcast:dashboard.sides.swap")}
				</SendouButton>
				<InkTeam side={sides()[1]} colors={colors()} />
			</div>
			<div class={styles.inkSwatches}>
				{/* each swatch split the way the game's HUD has it, Alpha's color on the left */}
				{BROADCAST_INK_COLORS.map((color) => (
					<SendouButton
						variant="minimal"
						class={[
							styles.inkSwatch,
							ink()?.key === color.key ? styles.inkSwatchSelected : null,
						]
							.filter(Boolean)
							.join(" ")}
						title={t(`broadcast:ink.${color.key}`)}
						aria-label={t(`broadcast:ink.${color.key}`)}
						isDisabled={props.isDisabled}
						testId={`broadcast-ink-${color.key}`}
						onClick={() => void setInk({ key: color.key, ...gameOnAir() })}
					>
						<span style={{ background: color.a }} />
						<span style={{ background: color.b }} />
					</SendouButton>
				))}
				<SendouButton
					variant="minimal"
					icon={<X />}
					class={[
						styles.inkSwatch,
						styles.inkClear,
						ink() ? null : styles.invisible,
					]
						.filter(Boolean)
						.join(" ")}
					title={t("broadcast:dashboard.ink.clear")}
					aria-label={t("broadcast:dashboard.ink.clear")}
					isDisabled={props.isDisabled}
					testId="broadcast-ink-clear"
					onClick={() => void setInk(gameOnAir())}
				/>
			</div>
		</div>
	);
}

function InkTeam(props: {
	side: MatchSide;
	colors: ReturnType<typeof inkColorVars>;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<span class={styles.inkTeam} data-side={props.side.side}>
			<span
				class={styles.inkDot}
				style={{ background: props.colors[`--bc-team-${props.side.side}`] }}
			/>
			<span class="truncate">
				{props.side.team?.name ?? t("broadcast:overlay.tbd")}
			</span>
		</span>
	);
}

/** Results of the match on air reported since the last Take or "show now", which the next Take puts on air while the match is still the featured one. */
function ResultsNotOnAir(props: {
	match: BroadcastMatch;
	isFeatured: boolean;
	isDisabled: boolean;
}) {
	const { t } = useTranslation(["broadcast"]);
	const notOnAirCount = () =>
		props.match.progress.next.resultCount -
		props.match.progress.live.resultCount;
	const showResults = useCastMutation(mutations.showResults);
	const scores = () => ({
		count: notOnAirCount(),
		live: props.match.progress.live.scores.join("–"),
		next: props.match.progress.next.scores.join("–"),
	});

	return (
		<Show when={notOnAirCount() > 0}>
			<div class="stack horizontal sm items-center justify-between flex-wrap">
				<span class="text-xs text-warning">
					{props.isFeatured
						? t("broadcast:dashboard.resultsNotOnAir", scores())
						: t("broadcast:dashboard.resultsNotOnAirOfOnAirMatch", scores())}
				</span>
				<SendouButton
					size="small"
					variant="outlined"
					isDisabled={props.isDisabled}
					isPending={showResults.pending()}
					testId="broadcast-show-results-button"
					onClick={() =>
						void showResults({
							matchId: props.match.id,
							resultCount: props.match.progress.next.resultCount,
						})
					}
				>
					{t("broadcast:dashboard.showResults")}
				</SendouButton>
			</div>
		</Show>
	);
}

function ViewHeader(props: {
	view: BroadcastView;
	state: CastBroadcastState;
	/** Going on air by itself in a moment. */
	isImminent?: boolean;
	/** When the server was last heard from while it can't be, what is shown being of then. */
	lastHeardAt?: number | null;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<div class={styles.viewHeaderRow}>
			<h2
				class={styles.viewHeader}
				data-view={props.view}
				data-imminent={props.isImminent ? "true" : undefined}
			>
				{t(`broadcast:dashboard.${props.view}`)} ·{" "}
				{t(`broadcast:scene.${props.state[props.view].scene}`)}
			</h2>
			<Show when={props.lastHeardAt ?? null}>
				{(at) => <LastUpdate at={at()} />}
			</Show>
		</div>
	);
}

function LastUpdate(props: { at: number }) {
	const { t } = useTranslation(["broadcast"]);
	const now = useAutoRerender("second");

	return (
		<span class="text-xs text-warning" data-testid="broadcast-last-update">
			{t("broadcast:dashboard.connection.lastUpdate", {
				seconds: Math.max(0, Math.round((now().getTime() - props.at) / 1000)),
			})}
		</span>
	);
}

/** Time left of the scene on air, only while next goes on air by itself once it runs out (not held or waiting for a game event). */
function LiveTimer(props: {
	state: CastBroadcastState;
	now: number | null;
	/** Next goes on air by itself once the time runs out. */
	isTimed: boolean;
}) {
	const { t } = useTranslation(["broadcast"]);
	const timer = () => {
		const startedAt = Producer.liveStartedAt(props.state);
		const endsAt = Producer.liveEndsAt(CAST_PRODUCER_RULES, props.state);
		const now = props.now;
		if (
			startedAt === null ||
			endsAt === null ||
			now === null ||
			!props.isTimed
		) {
			return null;
		}

		return {
			progress: R.clamp((now - startedAt) / (endsAt - startedAt), {
				min: 0,
				max: 1,
			}),
			remainingMs: endsAt - now,
		};
	};

	return (
		<Show when={timer()}>
			{(shownTimer) => (
				<div class={styles.liveTimer}>
					<div class={styles.liveTimerTrack}>
						<div
							class={styles.liveTimerBar}
							style={{ width: `${shownTimer().progress * 100}%` }}
						/>
					</div>
					<span class="text-xs text-lighter">
						{t("broadcast:dashboard.timeLeft", {
							time: formatClock(shownTimer().remainingMs),
						})}
					</span>
				</div>
			)}
		</Show>
	);
}

function AutoTake(props: {
	state: CastBroadcastState;
	take: CastTake.TakeStatus;
	isDisabled: boolean;
}) {
	const { t } = useTranslation(["broadcast"]);
	const setAdvance = useCastMutation(mutations.setAdvance);

	return (
		<Switch
			fallback={
				<div class={styles.autoTake}>
					{props.take.remainingMs !== null ? (
						<span class={styles.autoTakeCountdown}>
							{t("broadcast:dashboard.autoIn", {
								time: formatClock(props.take.remainingMs),
							})}
						</span>
					) : (
						<span class={styles.autoTakeCue}>
							<ScanEye size={14} />
							{props.take.gameCue === "start"
								? t("broadcast:dashboard.onGameStart")
								: t("broadcast:dashboard.onGameEnd")}
						</span>
					)}
					<SendouButton
						size="small"
						variant="outlined-destructive"
						icon={<Pause />}
						title={t("broadcast:dashboard.holdHint")}
						isDisabled={props.isDisabled}
						isPending={setAdvance.pending()}
						testId="broadcast-hold-button"
						onClick={() =>
							void setAdvance({ itemId: props.state.next.id, advance: "take" })
						}
					>
						{t("broadcast:dashboard.hold")}
					</SendouButton>
				</div>
			}
		>
			<Match when={!props.take.canTake}>
				<div class={styles.autoTake}>
					<span class={styles.autoTakeBlocked}>
						{t("broadcast:dashboard.needsMatch")}
					</span>
				</div>
			</Match>
			<Match
				when={props.take.remainingMs === null && props.take.gameCue === null}
			>
				<div class={styles.autoTake} />
			</Match>
		</Switch>
	);
}

interface QueueDrag {
	itemId: number;
	fromIndex: number;
	overIndex: number;
	/** Rects of the tabs when the drag started, the slots they sort into. */
	rects: DOMRect[];
	deltaX: number;
}

/** The staged items in the order they go on air, as tabs of the scene editor under them editing the one picked. Tabs are dragged to move them in the queue. */
function Queue(props: {
	state: CastBroadcastState;
	selected: CastProducerState;
	onSelect: (itemId: number) => void;
	/** Whether every OBS source has the clip, one going on air without it shows the OBS footage instead. */
	isClipOnSources: (clipId: string) => boolean;
}) {
	const { t } = useTranslation(["broadcast"]);
	const moveInQueue = useCastMutation(mutations.moveInQueue);
	const addToQueue = useCastMutation(mutations.addToQueue);
	// shown until the state with the move applied arrives over the stream
	const [move, setMove] = createSignal<{
		state: CastBroadcastState;
		itemId: number;
		toIndex: number;
	} | null>(null);
	const [drag, setDrag] = createSignal<QueueDrag | null>(null);
	const accessibility = createDndAccessibility({ id: "broadcast-queue" });
	const tabElements = new Map<number, HTMLLIElement>();
	let stopPointerTracking: (() => void) | undefined;

	onSettled(() => () => stopPointerTracking?.());

	const staged = () => {
		const current = move();

		return Producer.stagedItems(
			(current?.state === props.state
				? Producer.moveItem(props.state, current.itemId, current.toIndex)
				: null) ?? props.state,
		);
	};

	const startDrag = (itemId: number) => {
		const items = staged();
		const fromIndex = items.findIndex((item) => item.id === itemId);
		if (fromIndex === -1) return;

		setDrag({
			itemId,
			fromIndex,
			overIndex: fromIndex,
			rects: items.map(
				(item) =>
					tabElements.get(item.id)?.getBoundingClientRect() ?? new DOMRect(),
			),
			deltaX: 0,
		});
		accessibility.announce(announcements.dragStart(String(itemId)));
	};

	const moveTo = (deltaX: number) => {
		const current = drag();
		if (!current) return;

		const overIndex = closestTabIndex(current, deltaX);
		if (overIndex !== current.overIndex) {
			accessibility.announce(
				announcements.dragOver(
					String(current.itemId),
					String(staged()[overIndex]?.id ?? null),
				),
			);
		}
		setDrag({ ...current, deltaX, overIndex });
	};

	const endDrag = () => {
		const current = drag();
		// dropped now, not once the move has been saved
		onFlush(() => setDrag(null));
		if (!current) return;

		const over = staged()[current.overIndex];
		accessibility.announce(
			announcements.dragEnd(
				String(current.itemId),
				over ? String(over.id) : null,
			),
		);
		if (!over || over.id === current.itemId) return;

		const toIndex = current.overIndex;
		const newMove = { state: props.state, itemId: current.itemId, toIndex };
		onFlush(() => setMove(newMove));
		moveInQueue({ itemId: current.itemId, toIndex });
	};

	const cancelDrag = () => {
		const current = drag();
		setDrag(null);
		if (current) {
			accessibility.announce(announcements.dragCancel(String(current.itemId)));
		}
	};

	const handlePointerDown = (event: PointerEvent, itemId: number) => {
		stopPointerTracking = trackPointerDrag(
			event,
			{
				onStart: () => startDrag(itemId),
				onMove: (delta: Point) => moveTo(delta.x),
				onEnd: endDrag,
				onCancel: cancelDrag,
			},
			{ distance: QUEUE_DRAG_DISTANCE_PX },
		);
	};

	const handleKeyDown = (event: KeyboardEvent, itemId: number) => {
		const current = drag();

		if (!current) {
			if (event.code === "Space" || event.code === "Enter") {
				event.preventDefault();
				startDrag(itemId);
			}
			return;
		}

		if (event.code === "Space" || event.code === "Enter") {
			event.preventDefault();
			endDrag();
		} else if (event.code === "Escape") {
			event.preventDefault();
			cancelDrag();
		} else if (event.code === "ArrowRight" || event.code === "ArrowLeft") {
			event.preventDefault();
			const overIndex = R.clamp(
				current.overIndex + (event.code === "ArrowRight" ? 1 : -1),
				{ min: 0, max: current.rects.length - 1 },
			);
			moveTo(
				current.rects[overIndex].left - current.rects[current.fromIndex].left,
			);
		}
	};

	const tabTransform = (itemId: number, index: number): Point | null => {
		const current = drag();
		if (!current) return null;
		if (itemId === current.itemId) return { x: current.deltaX, y: 0 };

		const { fromIndex, overIndex, rects } = current;
		const shift = rects[fromIndex].width + tabGap(rects);
		if (fromIndex < overIndex && index > fromIndex && index <= overIndex) {
			return { x: -shift, y: 0 };
		}
		if (overIndex < fromIndex && index >= overIndex && index < fromIndex) {
			return { x: shift, y: 0 };
		}

		return { x: 0, y: 0 };
	};

	return (
		<div class={styles.queueBar}>
			<ol
				class={styles.queue}
				aria-label={t("broadcast:dashboard.queue.header")}
			>
				<For each={staged()} keyed={(item) => item.id}>
					{(item, idx) => (
						<QueueTab
							ref={(element) => tabElements.set(item().id, element)}
							state={props.state}
							item={item()}
							before={idx() === 0 ? props.state.live : staged()[idx() - 1]}
							idx={idx()}
							isSelected={item().id === props.selected.id}
							onSelect={props.onSelect}
							isClipOnSources={props.isClipOnSources}
							describedById={accessibility.describedById}
							isDragging={drag()?.itemId === item().id}
							transform={tabTransform(item().id, idx())}
							transition={
								!drag()
									? IDLE_SORTABLE_TRANSITION
									: drag()?.itemId !== item().id
										? SORT_TRANSITION
										: undefined
							}
							onPointerDown={(event) => handlePointerDown(event, item().id)}
							onKeyDown={(event) => handleKeyDown(event, item().id)}
						/>
					)}
				</For>
			</ol>
			<accessibility.Markup />
			<SendouButton
				variant="minimal"
				size="small"
				shape="square"
				icon={<Plus />}
				class={styles.queueAdd}
				onClick={() => {
					// the item queued gets the id after the last one given
					const queuedItemId = props.state.lastItemId + 1;
					onFlush(() => props.onSelect(queuedItemId));
					addToQueue({});
				}}
				title={t("broadcast:dashboard.queue.add")}
				aria-label={t("broadcast:dashboard.queue.add")}
				testId="broadcast-queue-add"
			/>
		</div>
	);
}

function closestTabIndex(drag: QueueDrag, deltaX: number) {
	const from = drag.rects[drag.fromIndex];
	const draggedCenter = from.left + deltaX + from.width / 2;

	let closest = drag.fromIndex;
	let closestDistance = Number.POSITIVE_INFINITY;
	for (const [index, rect] of drag.rects.entries()) {
		const distance = Math.abs(rect.left + rect.width / 2 - draggedCenter);
		if (distance < closestDistance) {
			closest = index;
			closestDistance = distance;
		}
	}

	return closest;
}

function tabGap(rects: DOMRect[]) {
	if (rects.length < 2) return 0;

	return rects[1].left - rects[0].right;
}

function QueueTab(props: {
	ref: (element: HTMLLIElement) => void;
	state: CastBroadcastState;
	item: CastProducerState;
	before: CastProducerState;
	idx: number;
	isSelected: boolean;
	onSelect: (itemId: number) => void;
	/** Whether every OBS source has the clip, one going on air without it shows the OBS footage instead. */
	isClipOnSources: (clipId: string) => boolean;
	describedById: string;
	isDragging: boolean;
	transform: Point | null;
	transition: string | undefined;
	onPointerDown: (event: PointerEvent) => void;
	onKeyDown: (event: KeyboardEvent) => void;
}) {
	const { t } = useTranslation(["broadcast"]);
	const tournament = useTournament();
	const SceneIcon = dynamic(() => SCENE_ICONS[props.item.scene]);
	let tab: HTMLDivElement | undefined;

	const isSelected = createMemo(() => props.isSelected);
	createEffect(isSelected, (selected) => {
		if (!selected || !tab) return;
		const selectedTab = tab;

		return whenAttached(
			() => selectedTab,
			() => scrollIntoQueueView(selectedTab),
		);
	});

	const warning = () => {
		const item = props.item;
		if (isItemMissingMatch(props.state, item)) {
			return t("broadcast:dashboard.needsMatch");
		}
		if (
			item.scene === "replays" &&
			item.clip &&
			!props.isClipOnSources(item.clip.id)
		) {
			return t("broadcast:dashboard.queue.clipMissing");
		}

		return null;
	};
	const removeFromQueue = useCastMutation(mutations.removeFromQueue);
	const detail = () => {
		const item = props.item;

		return itemDetail(item, {
			clipTitle:
				item.scene === "replays" && item.clip
					? broadcastClipTitle(t, item.clip)
					: undefined,
			teamName:
				item.scene === "team"
					? pickedTeamName({
							state: props.state,
							tournament: tournament(),
							item,
						})
					: undefined,
		});
	};
	const style = () => {
		const transform = transformToString(props.transform, { scale: false });
		if (!transform && !props.transition) return undefined;

		return { transform, transition: props.transition };
	};

	return (
		<li
			ref={props.ref}
			style={style()}
			class={styles.queueEntry}
			data-dragging={props.isDragging ? "true" : undefined}
		>
			<QueueGap before={props.before} item={props.item} />
			<div
				ref={(element) => {
					tab = element;
				}}
				class={styles.queueItem}
				data-selected={props.isSelected ? "true" : undefined}
			>
				<button
					{...(props.isSelected
						? sortableAttributes(props.describedById, () => props.isDragging)
						: {})}
					type="button"
					class={styles.queueSelect}
					aria-pressed={props.isSelected ? "true" : "false"}
					onClick={() => props.onSelect(props.item.id)}
					onPointerDown={(event) => props.onPointerDown(event)}
					onKeyDown={(event) => {
						// Space and Enter select a tab, picking it up by keyboard is left to the selected one
						if (props.isSelected) props.onKeyDown(event);
					}}
					data-testid={`broadcast-queue-item-${props.idx}`}
				>
					<span class={styles.queuePosition}>
						{props.idx === 0 ? t("broadcast:dashboard.next") : props.idx + 1}
					</span>
					<SceneIcon size={16} class={styles.queueIcon} />
					<span class={styles.queueLabel}>
						{t(`broadcast:scene.${props.item.scene}`)}
					</span>
					{detail() ? (
						<span class={[styles.queueLabel, "text-xs text-lighter"]}>
							{detail()}
						</span>
					) : null}
					<Show when={warning()}>
						{(shownWarning) => (
							<span
								role="img"
								class={styles.queueWarning}
								title={shownWarning()}
								aria-label={shownWarning()}
							>
								<TriangleAlert size={14} />
							</span>
						)}
					</Show>
				</button>
				{props.isSelected ? (
					<SendouButton
						variant="minimal-destructive"
						size="miniscule"
						shape="square"
						icon={<X />}
						aria-label={t("broadcast:dashboard.queue.remove")}
						isPending={removeFromQueue.pending()}
						testId={`broadcast-queue-remove-${props.idx}`}
						onClick={() => void removeFromQueue({ itemId: props.item.id })}
					/>
				) : null}
			</div>
		</li>
	);
}

/** Scrolls the queue sideways to show the tab, without moving the page as `scrollIntoView` would. */
function scrollIntoQueueView(tab: HTMLDivElement) {
	const queue = tab.closest("ol");
	if (!queue) return;

	const tabRect = tab.getBoundingClientRect();
	const queueRect = queue.getBoundingClientRect();

	if (tabRect.left < queueRect.left) {
		queue.scrollLeft -= queueRect.left - tabRect.left;
	} else if (tabRect.right > queueRect.right) {
		queue.scrollLeft += tabRect.right - queueRect.right;
	}
}

/** What puts the item on air besides a Take, picked from what can happen after the item before it. */
function QueueGap(props: {
	before: CastProducerState;
	item: CastProducerState;
}) {
	const { t } = useTranslation(["broadcast"]);
	const setAdvance = useCastMutation(mutations.setAdvance);
	const gameCue = () =>
		Producer.gameCue(CAST_PRODUCER_RULES, props.before, props.item);
	const options = () =>
		Producer.advanceOptions(CAST_PRODUCER_RULES, props.before, props.item);
	const current = () =>
		Producer.effectiveAdvance(CAST_PRODUCER_RULES, props.before, props.item);
	const CurrentIcon = dynamic(() => ADVANCE_ICONS[current()]);

	const label = (advance: BroadcastAdvance) => {
		if (advance === "take") return t("broadcast:dashboard.queue.onTake");
		if (advance === "timer") return t("broadcast:dashboard.queue.auto");

		return gameCue() === "start"
			? t("broadcast:dashboard.queue.onGameStart")
			: t("broadcast:dashboard.queue.onGameEnd");
	};
	const hint = (advance: BroadcastAdvance) => {
		if (advance === "take") return t("broadcast:dashboard.queue.onTakeHint");
		if (advance === "timer") return t("broadcast:dashboard.queue.autoHint");

		return gameCue() === "start"
			? t("broadcast:dashboard.queue.onGameStartHint")
			: t("broadcast:dashboard.queue.onGameEndHint");
	};

	return (
		<Show
			when={options().length !== 1}
			fallback={
				<span
					role="img"
					class={styles.queueGap}
					title={hint("take")}
					aria-label={label("take")}
				>
					<Hand size={14} />
				</span>
			}
		>
			<span class={styles.queueGap}>
				<SendouMenu
					trigger={
						<SendouButton
							variant="minimal"
							size="miniscule"
							shape="square"
							icon={<CurrentIcon />}
							class={[
								styles.queueGapToggle,
								current() !== "take" ? styles.queueGapAuto : null,
							]
								.filter(Boolean)
								.join(" ")}
							title={hint(current())}
							aria-label={label(current())}
						/>
					}
				>
					<For each={options()}>
						{(advance) => {
							const Icon = ADVANCE_ICONS[advance];

							return (
								<SendouMenuItem
									icon={<Icon size={16} />}
									isActive={advance === current()}
									onAction={() =>
										setAdvance({ itemId: props.item.id, advance })
									}
								>
									{hint(advance)}
								</SendouMenuItem>
							);
						}}
					</For>
				</SendouMenu>
			</span>
		</Show>
	);
}

/** The selected staged item: its scene and only the settings that scene uses. */
function SceneEditor(props: {
	state: CastBroadcastState;
	selected: CastProducerState;
	/** `null` when this browser has no clips the scanner cut for the broadcast. */
	scannerClips: ScannerClip[] | null;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<div class={styles.editor}>
			<div class="stack sm">
				<ScenePicker
					selected={props.selected.scene}
					liveScene={props.state.live.scene}
					isDisabled={(scene) => isSceneMissingMatch(props.state, scene)}
					renderTile={(scene, tile) => (
						<SetSceneButton
							itemId={props.selected.id}
							scene={scene}
							class={tile.class}
							isDisabled={tile.isDisabled}
						>
							{tile.children}
						</SetSceneButton>
					)}
				/>
				{props.state.match ? null : (
					<span class="text-xs text-lighter">
						{t("broadcast:dashboard.matchScenesOff")}
					</span>
				)}
			</div>
			<div class={styles.properties}>
				<TransitionProperty selected={props.selected} />
				{props.selected.scene === "bracket" ? (
					<BracketProperties state={props.state} selected={props.selected} />
				) : null}
				{props.selected.scene === "replays" ? (
					<ClipProperty
						selected={props.selected}
						scannerClips={props.scannerClips}
					/>
				) : null}
				{props.selected.scene === "team" ? (
					<>
						<TeamProperty state={props.state} selected={props.selected} />
						<TeamShowcaseProperty selected={props.selected} />
					</>
				) : null}
				<DurationProperty selected={props.selected} />
			</div>
		</div>
	);
}

function Property(props: { label: string; children: JSX.Element }) {
	return (
		<div class={styles.property}>
			<span class={styles.propertyLabel}>{props.label}</span>
			<div class="stack sm">{props.children}</div>
		</div>
	);
}

function TransitionProperty(props: { selected: CastProducerState }) {
	const { t } = useTranslation(["broadcast"]);
	const setTransition = useCastMutation(mutations.setTransition);

	return (
		<Property label={t("broadcast:dashboard.transition")}>
			<SendouChipRadioGroup aria-label={t("broadcast:dashboard.transition")}>
				{BROADCAST_TRANSITIONS.map((transition) => (
					<SendouChipRadio
						name="broadcast-transition"
						value={transition}
						checked={props.selected.transition === transition}
						onChange={() =>
							setTransition({
								itemId: props.selected.id,
								transition,
							})
						}
					>
						{t(`broadcast:transition.${transition}`)}
					</SendouChipRadio>
				))}
			</SendouChipRadioGroup>
		</Property>
	);
}

function BracketProperties(props: {
	state: CastBroadcastState;
	selected: CastProducerState;
}) {
	const { t } = useTranslation(["broadcast"]);
	const data = useDashboardData();
	const tournament = useTournament();
	const setBracket = useCastMutation(mutations.setBracket);
	const showableIdxs = () => BracketFocus.showableBracketIdxs(tournament());
	const shownIdx = () =>
		BracketFocus.resolveBracketIdx({
			pickedIdx: props.selected.bracketIdx,
			featuredMatchBracketIdx:
				props.state.match?.id === data().featuredMatchId
					? data().featuredMatchBracketIdx
					: null,
			showableIdxs: showableIdxs(),
		});
	const roundNames = () => {
		const idx = shownIdx();

		return idx === null ? undefined : data().eliminationRoundNames[idx];
	};
	const eliminationType = () => {
		const idx = shownIdx();

		return idx === null ? null : tournament().bracketsMeta[idx].type;
	};
	const sides = (): Array<{
		side: BroadcastBracketSide["type"];
		label: string;
	}> =>
		eliminationType() === "double_elimination"
			? [
					{ side: "winners", label: t("broadcast:dashboard.bracket.winners") },
					{ side: "losers", label: t("broadcast:dashboard.bracket.losers") },
				]
			: [{ side: "winners", label: t("broadcast:dashboard.bracket.rounds") }];

	return (
		<Show
			when={showableIdxs().length > 0}
			fallback={
				<Property label={t("broadcast:dashboard.bracket.focus")}>
					<span class="text-sm text-lighter">
						{t("broadcast:dashboard.bracket.none")}
					</span>
				</Property>
			}
		>
			{showableIdxs().length > 1 ? (
				<Property label={t("broadcast:dashboard.bracket.bracket")}>
					<SendouChipRadioGroup
						aria-label={t("broadcast:dashboard.bracket.bracket")}
						wrap
					>
						<SendouChipRadio
							name="broadcast-bracket"
							value="featured"
							checked={props.selected.bracketIdx === null}
							onChange={() => setBracket({ itemId: props.selected.id })}
						>
							{t("broadcast:dashboard.bracket.followFeatured")}
						</SendouChipRadio>
						<For each={showableIdxs()}>
							{(bracketIdx) => (
								<SendouChipRadio
									name="broadcast-bracket"
									value={String(bracketIdx)}
									checked={props.selected.bracketIdx === bracketIdx}
									onChange={() =>
										setBracket({
											itemId: props.selected.id,
											bracketIdx,
										})
									}
								>
									{tournament().bracketsMeta[bracketIdx].name}
								</SendouChipRadio>
							)}
						</For>
					</SendouChipRadioGroup>
				</Property>
			) : null}
			<Show when={roundNames()}>
				{(shownRoundNames) => (
					<For each={sides()} keyed={(side) => side.side}>
						{(side) => (
							<BracketSideProperty
								label={side().label}
								side={side().side}
								roundNames={shownRoundNames()[side().side]}
								canHide={
									eliminationType() === "double_elimination" &&
									props.selected.bracketSides[
										side().side === "winners" ? "losers" : "winners"
									] !== "hidden"
								}
								selected={props.selected}
							/>
						)}
					</For>
				)}
			</Show>
		</Show>
	);
}

function BracketSideProperty(props: {
	label: string;
	side: BroadcastBracketSide["type"];
	/** See `BracketFocus.sideRoundNames`. */
	roundNames: string[];
	canHide: boolean;
	selected: CastProducerState;
}) {
	const { t } = useTranslation(["broadcast"]);
	const setBracketSide = useCastMutation(mutations.setBracketSide);
	const items = (): Array<{ id: BroadcastBracketSideFocus; name: string }> => [
		...(props.canHide
			? [
					{
						id: "hidden" as const,
						name: t("broadcast:dashboard.bracket.hidden"),
					},
				]
			: []),
		{ id: "remaining", name: t("broadcast:dashboard.bracket.remaining") },
		{ id: 0, name: t("broadcast:dashboard.bracket.allRounds") },
		...props.roundNames.slice(1).map((round, roundIdx) => ({
			id: roundIdx + 1,
			name: t("broadcast:dashboard.bracket.fromRound", { round }),
		})),
	];
	const selectedKey = () => {
		const focus = props.selected.bracketSides[props.side];

		return typeof focus === "number"
			? Math.min(focus, Math.max(props.roundNames.length - 1, 0))
			: focus === "hidden" && !props.canHide
				? "remaining"
				: focus;
	};

	return (
		<Property label={props.label}>
			<SendouSelect
				aria-label={props.label}
				items={items()}
				selectedKey={selectedKey()}
				onSelectionChange={(key) => {
					if (
						typeof key === "number" ||
						key === "hidden" ||
						key === "remaining"
					) {
						setBracketSide({
							itemId: props.selected.id,
							side: props.side,
							focus: key,
						});
					}
				}}
				data-testid={`broadcast-bracket-${props.side}-select`}
			>
				{(item) => (
					<SendouSelectItem id={item.id} textValue={item.name}>
						{item.name}
					</SendouSelectItem>
				)}
			</SendouSelect>
			{props.side === "winners" ? (
				<span class="text-xs text-lighter">
					{t("broadcast:dashboard.bracket.explanation")}
				</span>
			) : null}
		</Property>
	);
}

function ClipProperty(props: {
	selected: CastProducerState;
	scannerClips: ScannerClip[] | null;
}) {
	const { t } = useTranslation(["broadcast"]);
	const setClip = useCastMutation(mutations.setClip);
	const picked = () => props.selected.clip ?? null;

	return (
		<Property label={t("broadcast:dashboard.clips.label")}>
			<Show
				when={props.scannerClips}
				fallback={
					<>
						<span class="text-sm">
							{picked()
								? `${broadcastClipTitle(t, picked()!)} · ${formatClock(picked()!.durationMs)}`
								: t("broadcast:dashboard.clips.none")}
						</span>
						<span class="text-xs text-lighter">
							{t("broadcast:dashboard.clips.notScannerBrowser")}
						</span>
					</>
				}
			>
				{(scannerClips) => (
					<ClipPicker
						picked={picked()}
						clips={scannerClips()}
						onPick={(clip) =>
							setClip({
								itemId: props.selected.id,
								clip: clip ?? undefined,
							})
						}
					/>
				)}
			</Show>
			<span class="text-xs text-lighter">
				{t("broadcast:dashboard.clips.explanation")}
			</span>
		</Property>
	);
}

function TeamProperty(props: {
	state: CastBroadcastState;
	selected: CastProducerState;
}) {
	const { t } = useTranslation(["broadcast"]);
	const tournament = useTournament();
	const setTeam = useCastMutation(mutations.setTeam);
	const items = () => {
		const featuredSides = props.state.match
			? matchSides(props.state.match, "next", props.state)
			: null;
		const featuredItem = (teamPick: "left" | "right", idx: 0 | 1) => ({
			id: teamPick,
			name: `${t(`broadcast:dashboard.team.${teamPick}`)} · ${
				featuredSides?.[idx].team?.name ?? t("broadcast:overlay.tbd")
			}`,
		});

		return [
			...(featuredSides
				? [featuredItem("left", 0), featuredItem("right", 1)]
				: []),
			...tournament().ctx.teams.map((team) => ({
				id: team.id,
				name: team.name,
			})),
		];
	};

	return (
		<Property label={t("broadcast:dashboard.team.label")}>
			<SendouSelect
				aria-label={t("broadcast:dashboard.team.label")}
				items={items()}
				selectedKey={props.selected.teamPick}
				onSelectionChange={(key) => {
					if (typeof key === "number" || key === "left" || key === "right") {
						setTeam({ itemId: props.selected.id, teamPick: key });
					}
				}}
				search={{ placeholder: t("broadcast:dashboard.team.search") }}
				data-testid="broadcast-team-select"
			>
				{(item) => (
					<SendouSelectItem id={item.id} textValue={item.name}>
						{item.name}
					</SendouSelectItem>
				)}
			</SendouSelect>
			<span class="text-xs text-lighter">
				{t("broadcast:dashboard.team.explanation")}
			</span>
		</Property>
	);
}

function TeamShowcaseProperty(props: { selected: CastProducerState }) {
	const { t } = useTranslation(["broadcast"]);
	const data = useDashboardData();
	const setTeamShowcase = useCastMutation(mutations.setTeamShowcase);
	const shown = () =>
		TeamShowcase.resolve({
			picked: props.selected.teamShowcase,
			availableTypes: data().teamShowcases,
		});

	return (
		<Show when={data().teamShowcases.length >= 2}>
			<Property label={t("broadcast:dashboard.teamShowcase")}>
				<SendouChipRadioGroup
					aria-label={t("broadcast:dashboard.teamShowcase")}
				>
					<For each={data().teamShowcases}>
						{(teamShowcase) => (
							<SendouChipRadio
								name="broadcast-team-showcase"
								value={teamShowcase}
								checked={shown() === teamShowcase}
								onChange={() =>
									setTeamShowcase({
										itemId: props.selected.id,
										teamShowcase,
									})
								}
							>
								{t(`broadcast:teamShowcase.${teamShowcase}`)}
							</SendouChipRadio>
						)}
					</For>
				</SendouChipRadioGroup>
			</Property>
		</Show>
	);
}

function DurationProperty(props: { selected: CastProducerState }) {
	const { t } = useTranslation(["broadcast"]);
	const setDuration = useCastMutation(mutations.setDuration);
	const durations = () => BROADCAST_SCENE_DURATIONS_MS[props.selected.scene];

	return (
		<Show when={durations()}>
			{(shownDurations) => (
				<Property label={t("broadcast:dashboard.duration.label")}>
					<SendouChipRadioGroup
						aria-label={t("broadcast:dashboard.duration.label")}
						wrap
					>
						<SendouChipRadio
							name="broadcast-duration"
							value="untilTake"
							checked={props.selected.durationMs === null}
							onChange={() => setDuration({ itemId: props.selected.id })}
						>
							{t("broadcast:dashboard.duration.untilTake")}
						</SendouChipRadio>
						<For each={shownDurations().optionsMs}>
							{(durationMs) => (
								<SendouChipRadio
									name="broadcast-duration"
									value={String(durationMs)}
									checked={props.selected.durationMs === durationMs}
									onChange={() =>
										setDuration({
											itemId: props.selected.id,
											durationMs,
										})
									}
								>
									{formatClock(durationMs)}
								</SendouChipRadio>
							)}
						</For>
					</SendouChipRadioGroup>
					{props.selected.scene === "starting" ? (
						<span class="text-xs text-lighter">
							{t("broadcast:dashboard.duration.countdown")}
						</span>
					) : null}
				</Property>
			)}
		</Show>
	);
}

function HeadlineForm(props: { headline: string }) {
	return (
		<SendouForm
			schema={broadcastHeadlineFormSchema}
			pageSearchParams={broadcastDashboardSearchParams}
			mutation={mutations.updateHeadline}
			defaultValues={{
				...useCastChannel(),
				headline: props.headline || null,
			}}
			submitButtonSize="small"
			fullWidth
		>
			{({ FormField }) => <FormField name="headline" />}
		</SendouForm>
	);
}

function NowPlayingForm(props: { nowPlaying: string }) {
	return (
		<SendouForm
			schema={broadcastNowPlayingFormSchema}
			pageSearchParams={broadcastDashboardSearchParams}
			mutation={mutations.updateNowPlaying}
			defaultValues={{
				...useCastChannel(),
				nowPlaying: props.nowPlaying || null,
			}}
			submitButtonSize="small"
			fullWidth
		>
			{({ FormField }) => <FormField name="nowPlaying" />}
		</SendouForm>
	);
}

/** The casters and their VDO.ninja links, saved with the form. Their volume is set in the mixer, see `CasterMixer`. */
function CastersForm(props: { state: CastBroadcastState }) {
	return (
		<SendouForm
			schema={broadcastCastersFormSchema}
			mutation={mutations.updateCasters}
			defaultValues={{
				...useCastChannel(),
				casters: props.state.settings.casters.map((caster) => ({
					userId: caster.userId,
					vdoNinjaUrl: caster.vdoNinjaUrl,
					isAudioOnly: caster.isAudioOnly,
				})),
			}}
			submitButtonSize="small"
			fullWidth
		>
			{({ FormField }) => <FormField name="casters" />}
		</SendouForm>
	);
}

function ObsAudioForm(props: { obsAudio: BroadcastObsAudio | null }) {
	return (
		<SendouForm
			schema={broadcastObsAudioFormSchema}
			mutation={mutations.updateObsAudio}
			defaultValues={{
				...useCastChannel(),
				inputName: props.obsAudio?.inputName ?? null,
				port: props.obsAudio?.port ?? BROADCAST_OBS_WEBSOCKET_DEFAULT_PORT,
				password: props.obsAudio?.password ?? null,
			}}
			submitButtonSize="small"
			fullWidth
		>
			{({ FormField }) => (
				<>
					<FormField name="port" />
					<FormField name="password" />
					<ObsCaptureCardField />
				</>
			)}
		</SendouForm>
	);
}

function Setup(props: {
	state: CastBroadcastState;
	/** The user's OBS URL for the channel, `null` until generated. */
	program: BroadcastOwnProgramData;
	statuses: ClipTransfer.ClipPeerStatus[];
	streamDeckFaces: StreamDeck.KeyFace[];
}) {
	const { t } = useTranslation(["broadcast", "common"]);
	const pointProgram = useCastMutation(mutations.pointProgram);
	const regenerateProgramKey = useCastMutation(mutations.regenerateProgramKey);
	const sourceCount = () => props.state.health.sources;

	return (
		<div class="stack xl">
			<section class="stack md">
				<div class="stack horizontal sm items-center justify-between flex-wrap">
					<h2 class={styles.panelHeader}>
						{t("broadcast:dashboard.setup.header")}
					</h2>
					<LinkButton
						to={`${BROADCAST_OVERLAYS_DOC_LINK}#setting-up-obs`}
						isExternal
						size="small"
						variant="outlined"
						icon={<SquareArrowOutUpRight />}
					>
						{t("broadcast:dashboard.setup.guide")}
					</LinkButton>
				</div>
				<Show
					when={props.program}
					fallback={
						<div class="stack sm items-start">
							<SendouButton
								size="small"
								icon={<KeyRound />}
								isPending={pointProgram.pending()}
								testId="broadcast-generate-key-button"
								onClick={() => void pointProgram({})}
							>
								{t("broadcast:dashboard.setup.generateKey")}
							</SendouButton>
						</div>
					}
				>
					{(program) => (
						<div class="stack sm">
							<InviteLinkInput
								label={t("broadcast:dashboard.setup.programLabel")}
								link={`${Config.siteDomain}${broadcastProgramPage(program().programKey)}`}
							/>
							<div class="stack horizontal sm flex-wrap">
								{program().isShowingThis ? null : (
									<Show
										when={program().showing}
										fallback={
											<SendouButton
												size="small"
												icon={<MonitorUp />}
												isPending={pointProgram.pending()}
												testId="broadcast-point-program-button"
												onClick={() => void pointProgram({})}
											>
												{t("broadcast:dashboard.setup.pointProgram")}
											</SendouButton>
										}
									>
										{(showing) => (
											<FormWithConfirm
												dialogHeading={t(
													"broadcast:dashboard.setup.pointProgramHeading",
													showing(),
												)}
												description={t(
													"broadcast:dashboard.setup.pointProgramDescription",
													showing(),
												)}
												submitButtonText={t(
													"broadcast:dashboard.setup.pointProgram",
												)}
												onConfirm={() => void pointProgram({})}
											>
												<SendouButton
													size="small"
													icon={<MonitorUp />}
													testId="broadcast-point-program-button"
												>
													{t("broadcast:dashboard.setup.pointProgram")}
												</SendouButton>
											</FormWithConfirm>
										)}
									</Show>
								)}
								<FormWithConfirm
									dialogHeading={t(
										"broadcast:dashboard.setup.regenerateKeyHeading",
									)}
									description={t(
										"broadcast:dashboard.setup.regenerateKeyDescription",
									)}
									submitButtonText={t(
										"broadcast:dashboard.setup.regenerateKey",
									)}
									submitButtonVariant="destructive"
									onConfirm={() => void regenerateProgramKey({})}
								>
									<SendouButton
										size="small"
										variant="minimal-destructive"
										icon={<RefreshCw />}
										testId="broadcast-regenerate-key-button"
									>
										{t("broadcast:dashboard.setup.regenerateKey")}
									</SendouButton>
								</FormWithConfirm>
							</div>
						</div>
					)}
				</Show>
				<ul class={styles.checklist}>
					<Show when={props.program}>
						{(program) => (
							<SetupCheck isDone={program().isShowingThis}>
								{program().isShowingThis
									? t("broadcast:dashboard.setup.programShowsThis")
									: program().showing
										? t(
												"broadcast:dashboard.setup.programShowsOther",
												program().showing!,
											)
										: t("broadcast:dashboard.setup.programShowsNothing")}
							</SetupCheck>
						)}
					</Show>
					<SetupCheck isDone={sourceCount() > 0}>
						{sourceCount() > 0
							? t("broadcast:dashboard.health.obsConnected")
							: t("broadcast:dashboard.health.obsNotConnected")}
					</SetupCheck>
				</ul>
				<ClipOverlays statuses={props.statuses} />
				<Show when={props.program}>
					{(program) => (
						<div class="stack sm">
							<div class="stack horizontal xs items-center">
								<h3 class="text-sm font-semi-bold">
									{t("broadcast:dashboard.setup.obsAudioHeader")}
								</h3>
								<InfoPopover tiny>
									{t("broadcast:dashboard.setup.obsAudio")}
								</InfoPopover>
							</div>
							<ObsAudioForm obsAudio={program().obsAudio} />
						</div>
					)}
				</Show>
			</section>
			<section class="stack md">
				<div class="stack horizontal xs items-center">
					<h2 class={styles.panelHeader}>
						{t("broadcast:dashboard.setup.castersHeader")}
					</h2>
					<InfoPopover tiny>
						{t("broadcast:dashboard.setup.casters")}
					</InfoPopover>
				</div>
				<CastersForm state={props.state} />
			</section>
			<section class="stack md">
				<div class="stack horizontal sm items-center justify-between flex-wrap">
					<h2 class={styles.panelHeader}>
						{t("broadcast:dashboard.setup.scannerHeader")}
					</h2>
					<LinkButton
						to={SCANNER_PAGE}
						size="small"
						variant="outlined"
						icon={<ScanEye />}
					>
						{t("broadcast:dashboard.setup.openScanner")}
					</LinkButton>
				</div>
				<ul class={styles.checklist}>
					<SetupCheck isDone={props.state.health.scanners > 0}>
						{props.state.health.scanners > 0
							? t("broadcast:dashboard.health.scannerConnected")
							: t("broadcast:dashboard.health.noScanner")}
					</SetupCheck>
				</ul>
			</section>
			<section class="stack md">
				<h2 class={styles.panelHeader}>{t("common:streamDeck.header")}</h2>
				<StreamDeckSetup faces={props.streamDeckFaces}>
					{t("broadcast:dashboard.streamDeck.explanation")}
				</StreamDeckSetup>
			</section>
		</div>
	);
}

function SetupCheck(props: { isDone: boolean; children: JSX.Element }) {
	return (
		<li class={styles.check} data-done={props.isDone ? "true" : undefined}>
			{props.isDone ? <CircleCheck size={18} /> : <CircleDashed size={18} />}
			{props.children}
		</li>
	);
}

function ClipOverlays(props: { statuses: ClipTransfer.ClipPeerStatus[] }) {
	const { t } = useTranslation(["broadcast"]);
	const shownStatuses = () => withOnePreview(props.statuses);

	return (
		<div class="stack xs text-sm">
			<span class="font-semi-bold">
				{t("broadcast:dashboard.clips.overlays")}
			</span>
			<For
				each={shownStatuses()}
				keyed={(status) => status.peer.id}
				fallback={
					<span class="text-lighter">
						{t("broadcast:dashboard.clips.noOverlays")}
					</span>
				}
			>
				{(status) => (
					<span>
						{t(`broadcast:dashboard.clips.role.${status().peer.role}`)} ·{" "}
						<span class="text-lighter">{status().connectionState}</span>
						<Show
							when={status().receivedClipIds !== null && status().clipCount > 0}
						>
							{" "}
							·{" "}
							{!hasEveryClip(status())
								? t("broadcast:dashboard.clips.progress", {
										received: status().receivedClipIds?.length ?? 0,
										total: status().clipCount,
									})
								: status().transferMs !== null
									? t("broadcast:dashboard.clips.lastTransfer", {
											seconds: ((status().transferMs ?? 0) / 1000).toFixed(1),
										})
									: t("broadcast:dashboard.clips.upToDate")}
						</Show>
					</span>
				)}
			</For>
		</div>
	);
}

/** What theme the overlays wear, its CSS and weapon images being set in the designer. */
function Theme(props: { state: CastBroadcastState; designUrl: string }) {
	const { t } = useTranslation(["broadcast", "forms"]);
	const data = useDashboardData();
	const presetKey = () => data().themePresetKey;
	const isDefault = () =>
		!props.state.settings.css &&
		Object.keys(props.state.settings.variables).length === 0;

	return (
		<div class="stack md items-start">
			<div class="stack xs">
				<span class="text-sm font-semi-bold">
					{isDefault()
						? t("broadcast:dashboard.theme.none")
						: presetKey()
							? t(`broadcast:design.preset.${presetKey()!}`)
							: t("broadcast:dashboard.theme.own")}
				</span>
				<span class="text-xs text-lighter">
					{isDefault()
						? t("broadcast:dashboard.theme.noneHint")
						: presetKey()
							? t("broadcast:dashboard.theme.presetHint")
							: t("broadcast:dashboard.theme.ownHint")}
				</span>
				<span class="text-xs text-lighter">
					{t("forms:labels.broadcastWeaponImages")}:{" "}
					{t(
						`forms:options.broadcastWeaponImages.${props.state.settings.weaponImages}`,
					)}
				</span>
			</div>
			<LinkButton to={props.designUrl} size="small" icon={<Brush />}>
				{t("broadcast:dashboard.theme.design")}
			</LinkButton>
		</div>
	);
}

/** Whether every OBS source has the clip. */
function isOnEverySource(
	statuses: ClipTransfer.ClipPeerStatus[],
	clipId: string,
) {
	return statuses
		.filter((status) => status.peer.role === "source")
		.every((status) => status.receivedClipIds?.includes(clipId));
}

function hasEveryClip(status: ClipTransfer.ClipPeerStatus) {
	return status.receivedClipIds?.length === status.clipCount;
}

/** The dashboard's live and next previews as one row, the one still missing clips if either is. */
function withOnePreview(statuses: ClipTransfer.ClipPeerStatus[]) {
	const previews = statuses.filter((status) => status.peer.role === "preview");
	const preview =
		previews.find((status) => !hasEveryClip(status)) ?? previews[0];

	return statuses.filter(
		(status) => status.peer.role !== "preview" || status === preview,
	);
}

/** Name of the team the item's team scene shows, `undefined` while the featured match's isn't decided. */
function pickedTeamName({
	state,
	tournament,
	item,
}: {
	state: CastBroadcastState;
	tournament: Tournament;
	item: CastProducerState;
}) {
	if (typeof item.teamPick === "number") {
		return tournament.teamById(item.teamPick)?.name;
	}
	if (!state.match) return undefined;

	return matchSides(state.match, "next", state)[
		item.teamPick === "left" ? 0 : 1
	].team?.name;
}

/** Clip or team and length of a staged item, e.g. "Triple splat · 0:25". */
function itemDetail(
	item: CastProducerState,
	{ clipTitle, teamName }: { clipTitle?: string; teamName?: string },
) {
	const length = Producer.lengthMs(CAST_PRODUCER_RULES, item);

	return [clipTitle, teamName, length !== null ? formatClock(length) : null]
		.filter(Boolean)
		.join(" · ");
}

/** The scene shows the featured match's teams while no match is cast, see `needsFeaturedMatch`. */
function isSceneMissingMatch(state: CastBroadcastState, scene: CastScene) {
	return !state.match && needsFeaturedMatch(scene);
}

/** Like {@link isSceneMissingMatch}, the team scene also when it follows one of the match's sides. */
function isItemMissingMatch(
	state: CastBroadcastState,
	item: CastProducerState,
) {
	return !state.match && needsFeaturedMatch(item.scene, item.teamPick);
}
