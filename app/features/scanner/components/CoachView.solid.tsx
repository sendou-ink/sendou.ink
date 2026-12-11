// twin-of: CoachView.tsx@44b73bff7891
/**
 * Coach mode (`view=coach&name=`): a scanned file's games and their coach
 * events (core/CoachEvents.ts) beside a player of the file, each jumping the
 * video to it. While game filters (core/CoachFilters.ts) are set, playback
 * skips the hidden games and the footage between games. Only the scan is
 * saved, so a file not opened this visit has to be picked again.
 */

import * as R from "remeda";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	Match,
	onCleanup,
	Show,
	Switch,
} from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { toastQueue } from "~/components/elements/Toast";
import { GameTimeline } from "~/components/GameTimeline";
import { WeaponImage } from "~/components/Image";
import { FolderOpen } from "~/components/icons/lucide";
import { planLinkPath } from "~/features/map-planner/plans-urls";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useSearchParam } from "~/modules/search-params/hooks";
import { formatDuration, formatMinutesSeconds } from "~/utils/duration";
import { logger } from "~/utils/logger";
import { SCANNER_PAGE } from "~/utils/urls";
import * as CoachEvents from "../core/CoachEvents";
import * as CoachFilters from "../core/CoachFilters";
import * as CoachPlan from "../core/CoachPlan";
import * as CoachPlayback from "../core/CoachPlayback";
import { povDeathTimes } from "../core/clips/scoring";
import { modeLabel, stageLabel } from "../core/labels";
import { type BuiltMatch, isHistoryOnly } from "../core/match-builder";
import type { ScannerMatch } from "../core/scanner-match";
import { matchResult } from "../core/sessions";
import { scannerSearchParams } from "../scanner-search-params";
import { CoachControls, type CoachJumps } from "./CoachControls";
import { CoachDrawing } from "./CoachDrawing";
import { CoachFilterBar } from "./CoachFilterBar";
import { type CoachGame, CoachGameStrip, gameAt } from "./CoachGameStrip";
import { CoachLifeCard } from "./CoachLifeCard";
import { CoachMinimap } from "./CoachMinimap";
import styles from "./CoachView.module.css";
import {
	gameTimelineProps,
	TEAM_LABELS,
	timelineOrigin,
} from "./game-timeline-view";
import { NotFound } from "./NotFound";
import { SessionHeader } from "./SessionHeader";
import type { ScanEvent } from "./session-data";
import { cachedBuild, useStoredVod, useVodMinimaps } from "./vod-data";
import {
	rememberVisitVodFile,
	useVodScan,
	VOD_FILE_ACCEPT,
	visitVodFile,
} from "./vod-scan";

const ALL = "ALL";

const DEFAULT_CATEGORY: CoachEvents.CoachEventCategory = "Special";

const CATEGORIES = R.unique(
	CoachEvents.DEFINITIONS.map((definition) => definition.category),
);

/** Coach data keyed by the build, so the player's time updates don't redo it. */
const coachDataCache = new WeakMap<
	readonly BuiltMatch<ScanEvent>[],
	CoachSessionGame[]
>();

interface CoachSessionGame extends CoachGame {
	/** the game's coach events told from each team's side; POV footage's are its POV team's either way */
	events: [CoachEvents.CoachEvent[], CoachEvents.CoachEvent[]];
	/** the POV player's lives, chronological */
	lives: CoachEvents.CoachLife[];
	/** null when the game has no objective or player-status reads to chart */
	timeline: {
		/** seconds into the video the charts' 0 is at */
		origin: number;
		props: ReturnType<typeof gameTimelineProps>;
	} | null;
}

interface CoachEntry extends CoachEvents.CoachEvent {
	game: CoachGame;
}

/** A team picked to coach a cast from, by game number: the games are rebuilt with the scan's events. Carries over to the file's other casts by player names. */
interface CastPick {
	gameNumber: number;
	team: CoachEvents.Team;
}

export function CoachView() {
	const [name] = useSearchParam(scannerSearchParams, "name");
	const scan = useVodScan();

	return (
		<Show
			when={name() !== null}
			fallback={<NotFound>No file was picked.</NotFound>}
		>
			{/* a one-item list keyed by the name: another file mounts anew */}
			<For each={[name()!]}>
				{(picked) => (
					<Show
						when={scan().name === picked}
						fallback={<StoredCoachSession name={picked} />}
					>
						<CoachSession name={picked} events={scan().events} />
					</Show>
				)}
			</For>
		</Show>
	);
}

/** A scan saved in an earlier visit. */
function StoredCoachSession(props: { name: string }) {
	const stored = useStoredVod(() => props.name);
	const readyEvents = () => {
		const current = stored();
		return current.state === "ready" ? current.events : null;
	};

	return (
		<Switch>
			<Match when={stored().state === "missing"}>
				<NotFound>This VoD is no longer saved.</NotFound>
			</Match>
			<Match when={readyEvents()}>
				{(events) => <CoachSession name={props.name} events={events()} />}
			</Match>
		</Switch>
	);
}

function CoachSession(props: {
	/** the scanned file's name */
	name: string;
	events: readonly ScanEvent[];
}) {
	let video: HTMLVideoElement | undefined;
	const [startAt] = useSearchParam(scannerSearchParams, "t");
	const [file, setFile] = createSeededSignal<File | null>(() =>
		visitVodFile(props.name),
	);
	const url = createMemo(() => fileUrl(file()));
	const games = createMemo(() => coachData(cachedBuild(props.events)));
	/** the category opened with: the first one with events when the file is all casts, never following later events */
	const initialCategory = createMemo<CoachEvents.CoachEventCategory>(
		(opened) => {
			if (opened) return opened;
			const isCastsOnly =
				games().length > 0 && games().every((game) => game.match.cast);
			return isCastsOnly ? firstCategoryOf(games()) : DEFAULT_CATEGORY;
		},
	);
	const [category, setCategory] =
		createSeededSignal<CoachEvents.CoachEventCategory>(() => initialCategory());
	const [type, setType] = createSignal<CoachEvents.CoachEventType | typeof ALL>(
		ALL,
	);
	const [selectedKey, setSelectedKey] = createSignal<string | null>(null);
	const [gameFilters, setGameFilters] = createSignal<CoachFilters.Filters>(
		CoachFilters.DEFAULT_FILTERS,
	);
	const [castPickState, setCastPicks] = createSignal<CastPick[]>([]);
	const [currentTime, setCurrentTime] = createSeededSignal<number>(
		() => startAt() ?? 0,
	);
	const [isPaused, setIsPaused] = createSignal(true);
	const [speed, setSpeed] = createSignal(1);
	const minimaps = useVodMinimaps(() => props.name);
	const [isMapBig, setIsMapBig] = createSignal(false);

	const castPicks = createMemo(() =>
		castPickState().flatMap(({ gameNumber, team }): CoachEvents.CastPick[] => {
			const game = games().find((candidate) => candidate.number === gameNumber);
			return game ? [{ match: game.match, team }] : [];
		}),
	);
	const teamOf = (game: CoachGame) =>
		CoachEvents.coachedTeam(game.match, castPicks()) ?? 0;
	const resultOf = (game: CoachGame) =>
		game.match.cast ? castResult(game.match, teamOf(game)) : game.result;
	const stripGames = createMemo(() =>
		games().map((game) => ({
			...game,
			result: resultOf(game),
		})),
	);
	const options = createMemo(() =>
		CoachFilters.options(
			games().map((game) => game.match),
			castPicks(),
		),
	);
	const isShown = (game: CoachGame) =>
		CoachFilters.passes(game.match, gameFilters(), castPicks());
	const shownGames = createMemo(() => games().filter(isShown));
	const hasEntries = () =>
		games().some((game) => game.events.some((side) => side.length > 0));
	const entriesOf = (
		eventsOf: (game: CoachSessionGame) => CoachEvents.CoachEvent[],
	) =>
		shownGames().flatMap((game) =>
			eventsOf(game).map((event): CoachEntry => ({ ...event, game })),
		);
	const entries = createMemo(() =>
		entriesOf((game) => game.events[teamOf(game)]),
	);
	const momentEntries = createMemo(() =>
		entriesOf((game) => CoachEvents.highestTiers(game.events[teamOf(game)])),
	);
	const counts = createMemo(() => {
		const result = new Map<CoachEvents.CoachEventType, number>();
		for (const entry of entries()) {
			result.set(entry.type, (result.get(entry.type) ?? 0) + 1);
		}
		return result;
	});
	const categoryCounts = createMemo(() =>
		R.countBy(momentEntries(), (entry) => CoachEvents.category(entry.type)),
	);
	const shown = createMemo(() =>
		type() === ALL
			? momentEntries().filter(
					(entry) => CoachEvents.category(entry.type) === category(),
				)
			: entries().filter((entry) => entry.type === type()),
	);
	const currentGame = createMemo(() => gameAt(games(), currentTime()));
	const minimap = createMemo(() => {
		const game = currentGame();
		return game
			? minimaps().findLast(
					(candidate) =>
						candidate.t <= currentTime() && candidate.t >= game.match.startsAt!,
				)
			: undefined;
	});
	const timelineGame = createMemo(
		() =>
			shownGames().findLast(
				(game) =>
					game.match.startsAt !== null && game.match.startsAt <= currentTime(),
			) ?? shownGames()[0],
	);
	const timeline = () => timelineGame()?.timeline;
	const castGame = () => {
		const game = timelineGame();
		return game?.match.cast ? game : undefined;
	};
	const isCategoryCastless = () =>
		shownGames().length > 0 &&
		shownGames().every((game) => game.match.cast) &&
		CoachEvents.followsPovPlayer(category());

	const pickCastTeam = (game: CoachGame, team: CoachEvents.Team) =>
		setCastPicks((picks) => [
			...picks.filter((pick) => pick.gameNumber !== game.number),
			{ gameNumber: game.number, team },
		]);

	/** Picking from the lists starts the video; the bar's steps keep it paused or playing. */
	const seek = (t: number, { play }: { play: boolean }) => {
		if (!video) return;
		video.currentTime = t;
		setCurrentTime(t);
		if (play) void video.play().catch(() => {});
	};

	const jumpTo = (entry: CoachEntry, playback: { play: boolean }) => {
		setSelectedKey(entryKey(entry));
		seek(entry.start, playback);
	};

	const selectGame = (game: CoachGame, playback: { play: boolean }) => {
		if (game.match.startsAt !== null) seek(game.match.startsAt, playback);
	};

	const togglePlay = () => {
		if (!video) return;
		if (video.paused) void video.play().catch(() => {});
		else video.pause();
	};

	const seekBy = (seconds: number) => {
		if (!video) return;
		seek(Math.max(0, video.currentTime + seconds), { play: false });
	};

	const changeSpeed = (newSpeed: number) => {
		if (!video) return;
		video.defaultPlaybackRate = newSpeed;
		video.playbackRate = newSpeed;
	};

	const stepSpeed = (direction: CoachPlayback.Direction) => {
		if (!video) return;
		changeSpeed(CoachPlayback.speedStep(video.playbackRate, direction));
	};

	const jumps = createMemo(
		(): CoachJumps => ({
			GAME: stepsAlong(
				shownGames().filter((game) => game.match.startsAt !== null),
				(game) => game.match.startsAt!,
				currentTime(),
				(game) => selectGame(game, { play: false }),
			),
			LIFE: stepsAlong(
				shownGames().flatMap((game) => game.lives.map((life) => life.start)),
				(start) => start,
				currentTime(),
				(start) => seek(start, { play: false }),
			),
			EVENT: stepsAlong(
				shown(),
				(entry) => entry.start,
				currentTime(),
				(entry) => jumpTo(entry, { play: false }),
			),
			SECONDS: {
				previous: () => seekBy(-CoachPlayback.SECONDS_STEP_S),
				next: () => seekBy(CoachPlayback.SECONDS_STEP_S),
			},
		}),
	);

	const followPlayback = (playing: HTMLVideoElement) => {
		setCurrentTime(playing.currentTime);
		if (
			playing.paused ||
			playing.seeking ||
			!CoachFilters.isActive(gameFilters())
		) {
			return;
		}

		const game = gameAt(games(), playing.currentTime);
		if (game && isShown(game)) return;

		const nextShown = games().find(
			(candidate) =>
				candidate.match.startsAt !== null &&
				candidate.match.startsAt > playing.currentTime &&
				isShown(candidate),
		);
		if (nextShown) {
			playing.currentTime = nextShown.match.startsAt!;
		} else {
			playing.pause();
		}
	};

	const swapMapAndVideo = () =>
		url() && (minimap() || isMapBig())
			? () => setIsMapBig(!isMapBig())
			: undefined;
	const openPlanner = () => {
		const game = currentGame();
		return isPaused() && game && game.match.stage !== null
			? () => openInPlanner(game.match, teamOf(game), currentTime())
			: undefined;
	};
	const minimapView = () => (
		<CoachMinimap
			minimap={minimap()}
			currentTime={currentTime()}
			isInGame={currentGame() !== undefined}
			isBesideVideo={!url() || !isMapBig()}
			onSwap={swapMapAndVideo()}
			onOpenPlanner={openPlanner()}
		/>
	);
	/** the video lives here, outside the view's tree, so swapping places moves it instead of remounting it */
	const videoHost = (
		<div class={styles.videoHost}>
			<Show when={url()}>
				{(src) => (
					<>
						{/* biome-ignore lint/a11y/useMediaCaption: game footage has no captions */}
						<video
							ref={(element) => {
								video = element;
							}}
							class={styles.video}
							src={src()}
							playsinline
							onClick={(e) => {
								// with controls shown from the context menu, the video toggles itself
								if (!e.currentTarget.controls) togglePlay();
							}}
							onLoadedMetadata={(e) => {
								const t = startAt();
								if (t !== null) e.currentTarget.currentTime = t;
							}}
							onTimeUpdate={(e) => followPlayback(e.currentTarget)}
							onSeeked={(e) => setCurrentTime(e.currentTarget.currentTime)}
							onPlay={() => setIsPaused(false)}
							onPause={() => setIsPaused(true)}
							onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
						/>
						<Show when={isMapBig() ? undefined : currentGame()}>
							{(game) => (
								<CoachLifeCard
									lives={game().lives}
									match={game().match}
									currentTime={currentTime()}
								/>
							)}
						</Show>
					</>
				)}
			</Show>
		</div>
	) as HTMLDivElement;
	/** Holds the video's host for as long as it is rendered. Made in the page's document: a template clone belongs to an inert one, and adopting the video there resets it. */
	const videoSlot = () => {
		const slot = document.createElement("div");
		slot.className = styles.slot;
		slot.appendChild(videoHost);
		return slot;
	};

	return (
		<div class={styles.view}>
			<SessionHeader
				back={{
					to: scannerSearchParams.href(SCANNER_PAGE, {
						view: "vod",
						name: props.name,
					}),
					label: "Back to the file's games",
				}}
			>
				<div class={styles.title}>Coach mode</div>
				<div class={styles.fileName}>{props.name}</div>
			</SessionHeader>
			<div class={styles.games}>
				<CoachFilterBar
					filters={gameFilters()}
					options={options()}
					onChange={setGameFilters}
					summary={
						<span class={styles.gamesSummary}>
							{shownGames().length} of {games().length} games
						</span>
					}
				/>
				<CoachGameStrip
					games={stripGames()}
					isShown={isShown}
					currentTime={currentTime()}
					onSelect={(game) => selectGame(game, { play: true })}
				/>
			</div>
			<div class={styles.layout}>
				<div class={styles.player}>
					{url() ? (
						<div class={styles.stage}>
							{isMapBig() ? minimapView() : videoSlot()}
							{/* a one-item list keyed by the paused frame: another frame drops the drawing */}
							<For each={isPaused() ? [`${isMapBig()}-${currentTime()}`] : []}>
								{() => <CoachDrawing />}
							</For>
						</div>
					) : (
						<div class={styles.openFile}>
							<p>
								Open <b>{props.name}</b> again to watch it here: only its scan
								was saved.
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
										setFile(picked);
									}}
								/>
							</label>
						</div>
					)}
					{url() ? (
						<CoachControls
							isPaused={isPaused()}
							speed={speed()}
							jumps={jumps()}
							onTogglePlay={togglePlay}
							onSpeedChange={changeSpeed}
							onSpeedStep={stepSpeed}
							isMapBig={isMapBig()}
							onSwapMap={swapMapAndVideo() ?? null}
						/>
					) : null}
				</div>
				<Show when={url() ? timeline() : null}>
					{(shownTimeline) => (
						<div class={styles.timeline}>
							<GameTimeline
								{...shownTimeline().props}
								playhead={currentTime() - shownTimeline().origin}
								onSeek={(t) =>
									seek(Math.max(0, shownTimeline().origin + t), {
										play: false,
									})
								}
							/>
						</div>
					)}
				</Show>
				<div class={styles.events}>
					{url() && isMapBig() ? videoSlot() : minimapView()}
					<Show when={castGame()}>
						{(game) => (
							<CoachCastSide
								game={game()}
								team={teamOf(game())}
								onPick={(team) => pickCastTeam(game(), team)}
							/>
						)}
					</Show>
					<CoachEventFilter
						counts={counts()}
						categoryCounts={categoryCounts()}
						category={category()}
						pinnedCategory={initialCategory()}
						type={type()}
						onCategoryChange={(picked) => {
							setCategory(picked);
							setType(ALL);
						}}
						onTypeChange={setType}
					/>
					{shown().length === 0 ? (
						<p class={styles.empty}>
							{isCategoryCastless()
								? "Casts follow no single player, so they have none of these events."
								: !hasEntries()
									? "No events were found in this file."
									: "No events in the games shown."}
						</p>
					) : (
						<ol class={styles.list} aria-label="Events">
							<For each={shown()} keyed={entryKey}>
								{(entry) => (
									<li>
										<EntryButton
											entry={entry()}
											isSelected={entryKey(entry()) === selectedKey()}
											onClick={() => jumpTo(entry(), { play: true })}
										/>
									</li>
								)}
							</For>
						</ol>
					)}
				</div>
			</div>
		</div>
	);
}

function EntryButton(props: {
	entry: CoachEntry;
	isSelected: boolean;
	onClick: () => void;
}) {
	let button!: HTMLButtonElement;
	const isSelected = createMemo(() => props.isSelected);

	createEffect(isSelected, (selected) => {
		if (selected) revealInList(button);
	});

	return (
		<button
			ref={button}
			type="button"
			class={styles.entry}
			aria-current={props.isSelected ? "true" : "false"}
			onClick={() => props.onClick()}
		>
			<span class={styles.entryType}>
				{CoachEvents.label(props.entry.type)}
			</span>
			<span class={styles.entryTime}>
				{props.entry.time !== null
					? formatMinutesSeconds(props.entry.time)
					: null}
			</span>
			<span class={styles.entryWhere}>{gameLabel(props.entry)}</span>
			<span class={styles.entryPosition}>
				{formatDuration(props.entry.start)}
			</span>
		</button>
	);
}

/**
 * Which team a cast game is coached from, each told by its weapons. Its
 * player-following events (special uses, deaths, kills) and life summaries
 * are left out: the camera hops between players.
 */
function CoachCastSide(props: {
	game: CoachGame;
	team: CoachEvents.Team;
	onPick: (team: CoachEvents.Team) => void;
}) {
	return (
		<div class={styles.castSide}>
			<div class={styles.castSideHeader}>
				<span class={styles.castSideTitle}>Cast · coaching</span>
				<SendouChipRadioGroup>
					{([0, 1] as const).map((side) => (
						<SendouChipRadio
							name={`coach-cast-team-${props.game.number}`}
							value={String(side)}
							checked={props.team === side}
							onChange={() => props.onPick(side)}
						>
							<span class={styles.castTeam}>
								{TEAM_LABELS[side]}
								<For each={props.game.match.teams[side].players}>
									{(player) =>
										player.weaponId === null ? null : (
											<WeaponImage
												weaponSplId={player.weaponId}
												variant="badge"
												size={18}
											/>
										)
									}
								</For>
							</span>
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
			</div>
			<p class={styles.castSideNote}>
				Casts follow no single player: special uses, deaths, kills and lives are
				left out.
			</p>
		</div>
	);
}

/** The events shown: a category in the select, then a type of it as chips when it has more than one. */
function CoachEventFilter(props: {
	counts: Map<CoachEvents.CoachEventType, number>;
	/** a moment reaching several tiers counts once */
	categoryCounts: Partial<Record<CoachEvents.CoachEventCategory, number>>;
	category: CoachEvents.CoachEventCategory;
	/** listed even without events */
	pinnedCategory: CoachEvents.CoachEventCategory;
	type: CoachEvents.CoachEventType | typeof ALL;
	onCategoryChange: (category: CoachEvents.CoachEventCategory) => void;
	onTypeChange: (type: CoachEvents.CoachEventType | typeof ALL) => void;
}) {
	const countOf = (candidate: CoachEvents.CoachEventCategory) =>
		props.categoryCounts[candidate] ?? 0;
	const categoryItems = () =>
		CATEGORIES.filter(
			(candidate) =>
				candidate === props.category ||
				candidate === props.pinnedCategory ||
				countOf(candidate) > 0,
		).map((candidate) => ({
			id: candidate,
			label: candidate,
			count: countOf(candidate),
		}));
	const variants = createMemo(() =>
		CoachEvents.DEFINITIONS.filter(
			(definition) =>
				definition.category === props.category &&
				(definition.type === props.type || props.counts.has(definition.type)),
		),
	);

	return (
		<>
			<SendouSelect
				aria-label="Event category"
				items={categoryItems()}
				selectedKey={props.category}
				onSelectionChange={(key) => {
					if (key !== null) {
						props.onCategoryChange(key as CoachEvents.CoachEventCategory);
					}
				}}
			>
				{(item) => (
					<SendouSelectItem id={item.id}>
						{`${item.label} (${item.count})`}
					</SendouSelectItem>
				)}
			</SendouSelect>
			{variants().length > 1 ? (
				<SendouChipRadioGroup wrap>
					<SendouChipRadio
						name="coach-type"
						value={ALL}
						checked={props.type === ALL}
						onChange={() => props.onTypeChange(ALL)}
					>
						All ({countOf(props.category)})
					</SendouChipRadio>
					<For each={variants()}>
						{(definition) => (
							<SendouChipRadio
								name="coach-type"
								value={definition.type}
								checked={props.type === definition.type}
								onChange={() => props.onTypeChange(definition.type)}
							>
								{definition.variant} ({props.counts.get(definition.type) ?? 0})
							</SendouChipRadio>
						)}
					</For>
				</SendouChipRadioGroup>
			) : null}
		</>
	);
}

/**
 * Every game with its coach events, chronological. Games known only from the
 * battle log hold no gameplay and are left out of the numbering, as on the
 * cards.
 */
function coachData(built: readonly BuiltMatch<ScanEvent>[]) {
	const cached = coachDataCache.get(built);
	if (cached) return cached;

	const games = built
		.filter((b) => !isHistoryOnly(b))
		.map((b, index): CoachSessionGame => {
			const povDeaths = povDeathTimes(b.sources);
			const events = CoachEvents.ofMatch(b.match, povDeaths, 0);
			return {
				number: index + 1,
				match: b.match,
				result: matchResult(b),
				events: [
					events,
					b.match.cast ? CoachEvents.ofMatch(b.match, povDeaths, 1) : events,
				],
				lives: CoachEvents.lives(b.match, povDeaths),
				timeline:
					b.match.objective || b.match.playerStatus
						? timelineOf(b.match)
						: null,
			};
		});
	coachDataCache.set(built, games);
	return games;
}

/** The first category a file of casts has events in, coached from `teams[0]` as it opens. */
function firstCategoryOf(
	games: readonly CoachSessionGame[],
): CoachEvents.CoachEventCategory {
	const types = new Set(
		games.flatMap((game) => game.events[0].map((event) => event.type)),
	);
	return (
		CATEGORIES.find((candidate) =>
			CoachEvents.DEFINITIONS.some(
				(definition) =>
					definition.category === candidate && types.has(definition.type),
			),
		) ?? DEFAULT_CATEGORY
	);
}

/** Casts show no results screen as a rule, so the counter usually decides. */
function castResult(
	match: ScannerMatch,
	team: CoachEvents.Team,
): CoachGame["result"] {
	const winner =
		match.winner ?? CoachEvents.winnerByCount(match.objective?.samples ?? []);
	if (winner === null) return null;
	return winner === team ? "win" : "loss";
}

function timelineOf(match: ScannerMatch): CoachSessionGame["timeline"] {
	const origin = timelineOrigin(match);
	return { origin, props: gameTimelineProps(match, origin, TEAM_LABELS) };
}

function stepsAlong<T>(
	items: readonly T[],
	startOf: (item: T) => number,
	t: number,
	onJump: (item: T) => void,
): CoachJumps[keyof CoachJumps] {
	const jumpFor = (direction: CoachPlayback.Direction) => {
		const item = CoachPlayback.step(items, startOf, t, direction);
		return item === undefined ? null : () => onJump(item);
	};
	return { previous: jumpFor("previous"), next: jumpFor("next") };
}

/** The game at `t` as a plan, the coached team as team A. */
function openInPlanner(
	match: ScannerMatch,
	allyTeam: CoachEvents.Team,
	t: number,
) {
	CoachPlan.planAt({ match, allyTeam, t })
		.then((plan) => {
			const path = plan ? planLinkPath(plan) : null;
			if (!path) throw new Error("The game has no plan to open");
			window.open(path, "_blank", "noopener");
		})
		.catch((error) => {
			logger.error("Opening the game in the planner failed", error);
			toastQueue.add({
				message: `Opening the game in the planner failed: ${error}`,
				variant: "error",
			});
		});
}

/** Entries are rebuilt with the scan's events, so selection goes by their fields. */
function entryKey(entry: CoachEntry): string {
	return `${entry.game.number}-${entry.type}-${entry.start}`;
}

/** Scrolls the list (never the page) to an entry out of its view. */
function revealInList(button: HTMLButtonElement | undefined) {
	const list = button?.closest("ol");
	if (!button || !list) return;

	const entry = button.getBoundingClientRect();
	const view = list.getBoundingClientRect();
	const above = entry.top - view.top;
	const below = entry.bottom - view.bottom;
	if (above < 0) list.scrollBy({ top: above, behavior: "smooth" });
	else if (below > 0) list.scrollBy({ top: below, behavior: "smooth" });
}

function gameLabel(entry: CoachEntry): string {
	return [
		`Game ${entry.game.number}`,
		modeLabel(entry.game.match.mode),
		stageLabel(entry.game.match.stage),
	]
		.filter(Boolean)
		.join(" · ");
}

/** The file as an object URL, released when it changes or the view goes away. */
function fileUrl(file: File | null): string | null {
	if (!file) return null;
	const objectUrl = URL.createObjectURL(file);
	onCleanup(() => URL.revokeObjectURL(objectUrl));
	return objectUrl;
}
