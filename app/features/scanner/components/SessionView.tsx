/**
 * Everything below a session's page header, rendered identically for a live
 * session, a past session and a scanned VoD: the header the caller supplies
 * (fed the built matches and the summary line), the clip strip, then the
 * match cards newest first. A session mixing lobbies (private battles beside
 * X or open play) splits into lobby tabs; sets are a private battle concept,
 * so only that list gets set dividers; an X Battle set's end divides the X
 * list above its deciding game. Games known only from browsing the
 * battle log stay hidden until asked for. Live and File share this all the
 * way down to the clip cutter.
 */

import { dynamic, type JSX } from "@solidjs/web";
import * as R from "remeda";
import { type Accessor, createMemo, createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { ModeImage } from "~/components/Image";
import {
	ChevronDown,
	ChevronUp,
	Eye,
	EyeOff,
	Minus,
} from "~/components/icons/lucide";
import { MAP_START_EVENT_TYPE } from "../core/detectors/map-start";
import type { XRankPositionData } from "../core/detectors/x-rank/position";
import {
	type BuiltMatch,
	ingestSkipReasons,
	isHistoryOnly,
} from "../core/match-builder";
import { assignMatchSets } from "../core/match-sets";
import type { ScannerMatch } from "../core/scanner-match";
import { kdRatio, type SessionSummary, sessionSummary } from "../core/sessions";
import { type XBattleCards, xBattleCards } from "../core/x-battle";
import type { ScannerLobby } from "../scanner-types";
import type { ScannerClip } from "../store/clips";
import { ClipDialog } from "./ClipDialog";
import { ClipStrip } from "./ClipStrip";
import { MatchCard } from "./MatchCard";
import styles from "./SessionView.module.css";
import { aggregateSendStatus } from "./sendou-ingest";
import type {
	GetFrame,
	GetScanLog,
	ScanEvent,
	SessionKind,
} from "./session-data";
import { uploadStateOf } from "./UploadStatus";

type MatchKey = string | number;

const NO_KEYS: ReadonlySet<MatchKey> = new Set();

type LobbyGroup = "private" | "x" | "other";

const LOBBY_GROUPS: LobbyGroup[] = ["private", "x", "other"];

const LOBBY_GROUP_LABELS: Record<LobbyGroup, string> = {
	private: "Private Battle",
	x: "X Battle",
	other: "Other",
};

export interface SessionInfo {
	/** chronological */
	built: BuiltMatch<ScanEvent>[];
	/** `8 games · 5–3 · K/D 1.4 · 3 clips` */
	summaryLine: string;
	/** aligned with `built` */
	clipsByMatch: ScannerClip[][];
}

export function SessionView(props: {
	kind: SessionKind;
	/**
	 * `events` built into matches, chronological. Reusing the same `BuiltMatch`
	 * objects across renders lets the unchanged cards skip rendering.
	 */
	built: BuiltMatch<ScanEvent>[];
	/** chronological */
	events: readonly ScanEvent[];
	/** stream/file second positions count from */
	originT: number;
	/** this session's clips, best first */
	clips: readonly ScannerClip[];
	clipsTitle: string;
	/** a capture or scan is still adding to this session: its newest unfinished match can't expand yet */
	running: boolean;
	/** called once; `info`'s fields are reactive getters */
	header: (info: SessionInfo) => JSX.Element;
	getFrame: (event: ScanEvent) => GetFrame | undefined;
	/** the log of the scan the events came from, put into each game's Game data; absent where scans keep none (live) */
	getScanLog?: GetScanLog;
	/** logged in: Retry/Upload buttons show */
	canUpload?: boolean;
	/** absent for sessions whose matches never upload (VoD scans): the cards show no upload state */
	onUpload?: (built: BuiltMatch<ScanEvent>) => void;
	emptyText: string;
	/** where a card's coach mode link opens that game; absent or null: no link */
	coachHref?: (built: BuiltMatch<ScanEvent>) => string | null;
	/** rendered between the header and the clips (a scan's progress, an error) */
	children?: JSX.Element;
}) {
	const [playing, setPlaying] = createSignal<ScannerClip | null>(null);
	const [selectedGroup, setSelectedGroup] = createSignal<LobbyGroup | null>(
		null,
	);
	const [showHistory, setShowHistory] = createSignal(false);

	const skipReasons = createMemo(() => ingestSkipReasons(props.built));
	const clipsByMatch = createMemo(() =>
		props.built.map((b, index) =>
			clipsOf(b.match, props.built[index + 1]?.match, props.clips),
		),
	);
	const info: SessionInfo = {
		get built() {
			return props.built;
		},
		get summaryLine() {
			return summaryLine(sessionSummary(props.built), props.clips.length);
		},
		get clipsByMatch() {
			return clipsByMatch();
		},
	};
	const justFormedKeys = useJustFormedKeys(() => props.built.map(keyOf));
	// the game being played is the only one still gathering events; a newer
	// map intro means it is over even before that game has a card of its own
	const newerGameStarted = createMemo(() => {
		const lastBuiltT =
			props.built.at(-1)?.sources.at(-1)?.t ?? Number.NEGATIVE_INFINITY;
		return props.events.some(
			(event) => event.type === MAP_START_EVENT_TYPE && event.t > lastBuiltT,
		);
	});
	const groups = createMemo(() =>
		LOBBY_GROUPS.map((group) => ({
			group,
			matches: props.built.filter((b) => lobbyGroup(b.match.lobby) === group),
		})).filter(({ matches }) => matches.length > 0),
	);
	const activeGroup = () =>
		groups().find(({ group }) => group === selectedGroup()) ?? groups()[0];
	const historyCount = () =>
		activeGroup()?.matches.filter(isHistoryOnly).length ?? 0;
	const isShown = (b: BuiltMatch<ScanEvent>) =>
		showHistory() || !isHistoryOnly(b);
	const shownBuilt = createMemo(() => props.built.filter(isShown));

	const renderMatch = (b: Accessor<BuiltMatch<ScanEvent>>) => {
		const index = () => props.built.indexOf(b());
		return (
			<MatchCard
				built={b()}
				number={shownBuilt().indexOf(b()) + 1}
				originT={props.originT}
				kind={props.kind}
				justFormed={justFormedKeys().has(keyOf(b()))}
				expandable={
					!(
						props.running &&
						index() === props.built.length - 1 &&
						b().match.winner === null &&
						!newerGameStarted()
					)
				}
				upload={
					props.onUpload
						? uploadStateOf({
								send: aggregateSendStatus(b().sources),
								skipReason: skipReasons().get(b()),
								lobby: b().match.lobby,
								canUpload: props.canUpload ?? false,
								onUpload: () => props.onUpload?.(b()),
							})
						: null
				}
				clips={clipsByMatch()[index()]!}
				coachHref={props.coachHref?.(b()) ?? null}
				onPlayClip={setPlaying}
				getFrame={props.getFrame}
				getScanLog={props.getScanLog}
			/>
		);
	};

	return (
		<div class={styles.view}>
			<div class={styles.header}>{props.header(info)}</div>
			{props.children}
			<ClipStrip
				title={props.clipsTitle}
				clips={props.clips}
				onPlay={setPlaying}
				sourceLabel={(clip) => {
					const source = props.built.find((_, index) =>
						clipsByMatch()[index]!.includes(clip),
					);
					const number = source ? shownBuilt().indexOf(source) + 1 : 0;
					return number > 0 ? `Game ${number}` : "";
				}}
			/>
			<Show
				when={activeGroup()}
				fallback={<p class={styles.empty}>{props.emptyText}</p>}
			>
				{(active) => (
					<SendouTabs
						selectedKey={active().group}
						onSelectionChange={(key) => setSelectedGroup(key as LobbyGroup)}
					>
						<SendouTabList
							actions={
								historyCount() > 0 ? (
									<SendouButton
										variant="minimal"
										size="miniscule"
										class={styles.historyButton}
										icon={showHistory() ? <EyeOff /> : <Eye />}
										onClick={() => setShowHistory(!showHistory())}
									>
										{showHistory()
											? "Hide battle log"
											: `Show battle log (${historyCount()})`}
									</SendouButton>
								) : null
							}
						>
							<For each={groups()} keyed={({ group }) => group}>
								{(entry) => (
									<SendouTab
										id={entry().group}
										number={entry().matches.filter(isShown).length}
									>
										{LOBBY_GROUP_LABELS[entry().group]}
									</SendouTab>
								)}
							</For>
						</SendouTabList>
						<For each={groups()} keyed={({ group }) => group}>
							{(entry) => (
								<SendouTabPanel id={entry().group}>
									<MatchList
										matches={entry().matches.filter(isShown)}
										sets={entry().group === "private"}
										renderMatch={renderMatch}
									/>
								</SendouTabPanel>
							)}
						</For>
					</SendouTabs>
				)}
			</Show>
			<Show when={playing()}>
				{(clip) => (
					<ClipDialog
						clip={clip()}
						clips={props.clips}
						onPlay={setPlaying}
						onClose={() => setPlaying(null)}
					/>
				)}
			</Show>
		</div>
	);
}

interface MatchRow {
	built: BuiltMatch<ScanEvent>;
	/** the set number a divider above this match starts; null: no divider */
	setDivider: number | null;
	xCards: XBattleCards;
}

/** One lobby's matches newest first, with set dividers (numbered within the list) when `sets`. */
function MatchList(props: {
	/** chronological */
	matches: readonly BuiltMatch<ScanEvent>[];
	sets: boolean;
	renderMatch: (built: Accessor<BuiltMatch<ScanEvent>>) => JSX.Element;
}) {
	const rows = createMemo((): MatchRow[] => {
		const setNumbers = props.sets
			? assignMatchSets(props.matches.map((b) => b.match))
			: [];
		const showSetDividers = (setNumbers.at(-1) ?? 1) > 1;
		return [...props.matches].reverse().map((b, reverseIndex) => {
			const index = props.matches.length - 1 - reverseIndex;
			return {
				built: b,
				setDivider:
					showSetDividers && setNumbers[index + 1] !== setNumbers[index]
						? (setNumbers[index] ?? null)
						: null,
				xCards: xBattleCards(b.sources),
			};
		});
	});

	return (
		<div class={styles.matches}>
			<For each={rows()} keyed={(row) => keyOf(row.built)}>
				{(row) => {
					const built = createMemo(() => row().built);
					return (
						<>
							{row().setDivider !== null ? (
								<div class={styles.setDivider}>Set {row().setDivider}</div>
							) : null}
							{row().xCards.result || row().xCards.position ? (
								<XSetDivider cards={row().xCards} />
							) : null}
							{props.renderMatch(built)}
						</>
					);
				}}
			</For>
		</div>
	);
}

/** An X Battle set's end, above its deciding game: the set score, the X Power it left and the X Rank position. */
function XSetDivider(props: { cards: XBattleCards }) {
	const result = () => props.cards.result;
	const position = () => props.cards.position;
	const mode = () => result()?.mode ?? position()?.mode ?? null;
	const wins = () => result()?.results.filter((r) => r === "WIN").length ?? 0;
	const losses = () => (result()?.results.length ?? 0) - wins();
	return (
		<div class={styles.xSetDivider}>
			<span class={styles.xSetSummary}>
				<Show when={mode()}>{(m) => <ModeImage mode={m()} size={18} />}</Show>
				{result() ? (
					<span class={wins() > losses() ? styles.xSetWon : styles.xSetLost}>
						Set {wins() > losses() ? "won" : "lost"} {wins()}–{losses()}
					</span>
				) : null}
				<Show when={R.isNonNullish(result()?.power) ? result() : null}>
					{(setResult) => (
						<span>
							X Power {setResult().power!.toFixed(1)}
							{setResult().powerChange !== null ? (
								<span
									class={
										setResult().powerChange! >= 0
											? styles.xSetWon
											: styles.xSetLost
									}
								>
									{" "}
									({setResult().powerChange! >= 0 ? "+" : ""}
									{setResult().powerChange!.toFixed(1)})
								</span>
							) : null}
						</span>
					)}
				</Show>
				<Show when={position()}>{(p) => <XRankPosition position={p()} />}</Show>
			</span>
		</div>
	);
}

function XRankPosition(props: { position: XRankPositionData }) {
	const icon = () =>
		props.position.direction === "UP"
			? ChevronUp
			: props.position.direction === "DOWN"
				? ChevronDown
				: props.position.direction === "SAME"
					? Minus
					: null;
	const Icon = dynamic(() => icon() ?? Minus);
	return (
		<span class={styles.xRankPosition}>
			#{props.position.position ?? "?"}
			{icon() ? (
				<Icon
					size="1.25em"
					strokeWidth={3}
					aria-label={props.position.direction?.toLowerCase()}
					class={
						props.position.direction === "UP"
							? "text-success"
							: props.position.direction === "DOWN"
								? "text-warning"
								: undefined
					}
				/>
			) : null}
		</span>
	);
}

function lobbyGroup(lobby: ScannerLobby | null): LobbyGroup {
	if (lobby === "PRIVATE") return "private";
	if (lobby === "X") return "x";
	return "other";
}

/** stable render key for one match: its first source event's id, else its start */
function keyOf(built: BuiltMatch<ScanEvent>): MatchKey {
	const first = built.sources[0];
	return first?.id ?? `${first?.type}-${first?.t}`;
}

/** The clips anchored inside the game: from its start to the next game's. */
function clipsOf(
	match: ScannerMatch,
	next: ScannerMatch | undefined,
	clips: readonly ScannerClip[],
): ScannerClip[] {
	if (match.startsAt === null) return [];
	const start = match.startsAt;
	const end = next?.startsAt ?? Number.POSITIVE_INFINITY;
	return clips.filter((clip) => clip.t >= start && clip.t < end);
}

function summaryLine(summary: SessionSummary, clips: number): string {
	const kd = kdRatio(summary);
	return [
		`${summary.games} ${summary.games === 1 ? "game" : "games"}`,
		summary.games > 0 ? `${summary.wins}–${summary.losses}` : null,
		kd !== null ? `K/D ${kd.toFixed(1)}` : null,
		clips > 0 ? `${clips} ${clips === 1 ? "clip" : "clips"}` : null,
	]
		.filter(Boolean)
		.join(" · ");
}

interface TrackedKeys {
	keysId: string;
	seen: ReadonlySet<MatchKey>;
	justFormed: ReadonlySet<MatchKey>;
}

/**
 * Keys of the matches that showed up since the previous render. A list
 * arriving whole (a session loaded from storage) is not "just formed": every
 * card would animate in for something the user did not watch.
 */
function useJustFormedKeys(
	keys: Accessor<MatchKey[]>,
): Accessor<ReadonlySet<MatchKey>> {
	const tracked = createMemo<TrackedKeys>((previous?: TrackedKeys) => {
		const current = keys();
		const keysId = current.join("\u0000");
		if (!previous) {
			return { keysId, seen: new Set(current), justFormed: NO_KEYS };
		}
		if (previous.keysId === keysId) return previous;

		const freshKeys = current.filter((key) => !previous.seen.has(key));
		const justFormed =
			freshKeys.length === current.length && current.length > 1
				? NO_KEYS
				: new Set(freshKeys);
		return { keysId, seen: new Set(current), justFormed };
	});
	return () => tracked().justFormed;
}
