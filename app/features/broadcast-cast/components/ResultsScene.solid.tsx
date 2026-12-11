// twin-of: ResultsScene.tsx@6ed91971444c
import { isServer, type JSX } from "@solidjs/web";
import * as R from "remeda";
import { For, Show } from "solid-js";
import { Ability } from "~/components/Ability";
import { ModeImage, WeaponImage } from "~/components/Image";
import { useFitText } from "~/features/broadcast/broadcast-hooks";
import type {
	BroadcastGame,
	BroadcastMap,
	BroadcastObjectiveRead,
	BroadcastView,
	BroadcastWeaponImages,
} from "~/features/broadcast/broadcast-types";
import {
	combineStyles,
	formatClock,
	inkColorVars,
	type MatchSide,
	matchSides,
	roundLabel,
} from "~/features/broadcast/broadcast-utils";
import { Logo } from "~/features/broadcast/components/Logo";
import * as SetProgress from "~/features/broadcast/core/SetProgress";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { stageVideoUrl } from "~/utils/urls";
import type {
	BroadcastGameResult,
	CastBroadcastState,
} from "../broadcast-cast-types";
import {
	controlShares,
	scenePart,
	smoothLinePath,
} from "../broadcast-cast-utils";
import * as GameResult from "../core/GameResult";
import { HoldScene } from "./HoldScene";
import { PlayerReading } from "./PlayerReading";
import layout from "./ResultsScene.layout.module.css";
import look from "./ResultsScene.module.css";
import { SceneBackdrop } from "./SceneBackdrop";

const styles = combineStyles(look, layout);

const part = scenePart("results");

/** The objective panel's inner width, so the chart is drawn at about the canvas' own pixels. */
const CHART_WIDTH = 1160;
const CHART_HEIGHT = 236;
const CHART_PLOT_TOP = 8;
const CHART_LANE_HEIGHT = 14;
const CHART_LANE_GAP = 12;
const CHART_LABELS_HEIGHT = 30;
const CHART_TICK_SECONDS = 60;
/** How far (chart units, about canvas pixels) a read may sit off the smoothed line, evening out the steps between reads. */
const CHART_LINE_TOLERANCE = 3;
const FULL_COUNT = 100;

/**
 * Full screen after a game: the map in a tall panel on the left playing its flyover, on the right who won and by how
 * much, both teams' players with the weapons and main abilities they played and how the objective went. What the
 * scanner didn't read is left out, without a scanner the last game reported shows with the rosters.
 */
export function ResultsScene(props: {
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const resolved = () => {
		const match = props.state.match;
		const result = match
			? GameResult.resolve({
					match,
					view: props.view,
					scannedGame: props.state.scannedGame,
					ink: props.state.ink,
					swapSides: props.state.swapSides,
				})
			: null;

		return match && result ? { match, result } : null;
	};

	return (
		<Show
			when={resolved()}
			fallback={
				<HoldScene scene="results" state={props.state} view={props.view} />
			}
		>
			{(shown) => {
				const sides = () => matchSides(shown().match, props.view, props.state);
				const games = () => {
					const { match, result } = shown();
					const progress = match.progress[props.view];

					return SetProgress.gamesUntilDecided({
						progress: {
							...progress,
							gameNumber: result.gameNumber ?? progress.gameNumber,
						},
						match,
						currentWinner: result.gameNumber !== null ? result.winner : null,
					});
				};

				return (
					<div
						class={styles.results}
						// the game just played, still in its ink colors
						style={inkStyle(shown().result.ink)}
					>
						<SceneBackdrop />
						<MapPanel
							map={shown().result.map}
							round={roundLabel(shown().match)}
							winner={shown().result.winner}
							gameNumber={shown().result.gameNumber}
							games={games()}
							sides={sides()}
						/>
						<div class={styles.content} {...part("body")}>
							<div class={styles.teams}>
								<For each={sides()} keyed={(side) => side.side}>
									{(side, i) => (
										<ResultTeam
											side={side()}
											result={shown().result}
											weaponImages={props.state.settings.weaponImages}
											style={{ "--i": String(i()) } as JSX.CSSProperties}
										/>
									)}
								</For>
							</div>
							{shown().result.objective.length > 1 ? (
								<ObjectivePanel
									reads={shown().result.objective}
									sides={sides()}
								/>
							) : null}
						</div>
					</div>
				);
			}}
		</Show>
	);
}

function MapPanel(props: {
	map: BroadcastMap | null;
	/** Bracket and round, empty when neither is known. */
	round: string;
	/** Of the game shown, which might not be reported yet. */
	winner: 0 | 1 | null;
	/** Of the game shown, `null` when not known which of the set's it was. */
	gameNumber: number | null;
	/** Of the set, without the ones it ends before. */
	games: BroadcastGame[];
	sides: [MatchSide, MatchSide];
}) {
	const { t } = useTranslation(["broadcast", "game-misc"]);

	return (
		<div class={styles.map} {...part("map")}>
			<Show when={props.map ? String(props.map.stageId) : undefined} keyed>
				{(stageId) => (
					<video
						src={stageVideoUrl(Number(stageId) as BroadcastMap["stageId"])}
						class={styles.mapVideo}
						autoplay
						// a property, as React set it on the client (its server render writes the attribute)
						muted={isServer ? true : undefined}
						ref={(video) => {
							video.muted = true;
						}}
						loop
						playsinline
						{...part("map-video")}
					/>
				)}
			</Show>
			<div class={styles.mapInfo}>
				{props.round ? (
					<span class={styles.round} {...part("round")}>
						{props.round}
					</span>
				) : null}
				<ol class={styles.games} {...part("games")}>
					<For each={props.games} keyed={false}>
						{(game, i) => {
							const status = () =>
								gameStatus({
									gameNumber: props.gameNumber,
									game: game(),
									number: i + 1,
								});
							const gameWinner = () =>
								status() === "current" ? props.winner : game().winner;

							return (
								<li
									class={styles.game}
									data-status={status()}
									data-team={
										props.sides.find((side) => side.index === gameWinner())
											?.side
									}
									{...part("game-number")}
								>
									{status() === "current"
										? t("broadcast:overlay.game", { number: i + 1 })
										: i + 1}
								</li>
							);
						}}
					</For>
				</ol>
				<Show when={props.map}>
					{(map) => (
						<>
							<span class={styles.mode} {...part("mode")}>
								<ModeImage mode={map().mode} size={36} loading="eager" />
								{t(`game-misc:MODE_LONG_${map().mode}`)}
							</span>
							<span class={styles.stage} {...part("stage")}>
								{t(`game-misc:STAGE_${map().stageId}`)}
							</span>
						</>
					)}
				</Show>
			</div>
		</div>
	);
}

function ResultTeam(props: {
	side: MatchSide;
	result: BroadcastGameResult;
	weaponImages: BroadcastWeaponImages;
	style: JSX.CSSProperties;
}) {
	const { t } = useTranslation(["broadcast"]);
	const team = () => props.result.teams[props.side.index];
	const isWinner = () => props.result.winner === props.side.index;
	const score = () =>
		isWinner() && props.result.isKnockout
			? t("broadcast:overlay.knockout")
			: team().score;
	const name = () => props.side.team?.name ?? t("broadcast:overlay.tbd");
	const nameRef = useFitText<HTMLSpanElement>({ text: name });

	return (
		<section
			class={styles.team}
			data-team={props.side.side}
			data-winner={isWinner() ? "true" : undefined}
			style={props.style}
			{...part("team")}
		>
			<header class={styles.teamHeader} {...part("team-header")}>
				<Logo
					of={props.side.team}
					class={styles.teamLogo}
					{...part("team-logo")}
				/>
				<span ref={nameRef} class={styles.teamName} {...part("team-name")}>
					{name()}
				</span>
				{props.result.winner !== null ? (
					<span class={styles.result} {...part("result")}>
						{isWinner()
							? t("broadcast:overlay.win")
							: t("broadcast:overlay.lose")}
					</span>
				) : null}
				{score() !== null ? (
					<span class={styles.teamScore} {...part("team-score")}>
						{score()}
					</span>
				) : null}
			</header>
			<ul class={styles.players}>
				<For each={team().players} keyed={false}>
					{(player, i) => (
						<li
							class={styles.player}
							style={{ "--j": String(i) } as JSX.CSSProperties}
							{...part("player")}
						>
							<span class={styles.weapon} {...part("player-weapon")}>
								<Show
									when={
										player().weaponSplId !== null
											? player().weaponSplId
											: undefined
									}
								>
									{(weaponSplId) => (
										<WeaponImage
											weaponSplId={weaponSplId()}
											variant={
												props.weaponImages === "outlined" ? "badge" : "build"
											}
											size={72}
											loading="eager"
										/>
									)}
								</Show>
							</span>
							<span class={styles.playerName} {...part("player-name")}>
								<Show when={player().name}>
									{(playerName) => (
										<PlayerReading
											name={playerName()}
											class={styles.playerReading}
											{...part("player-reading")}
										/>
									)}
								</Show>
								{player().name}
							</span>
							{player().abilities.length > 0 ? (
								<span class={styles.abilities} {...part("player-abilities")}>
									<For each={player().abilities} keyed={false}>
										{(ability) => <Ability ability={ability()} size="HUGE" />}
									</For>
								</span>
							) : null}
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}

function ObjectivePanel(props: {
	reads: BroadcastObjectiveRead[];
	sides: [MatchSide, MatchSide];
}) {
	const { t } = useTranslation(["broadcast"]);
	const shares = () => controlShares(props.reads);

	return (
		<section class={styles.objective} {...part("objective")}>
			<div class={styles.control} {...part("control")}>
				<span class={styles.controlLabel}>
					{t("broadcast:overlay.control")}
				</span>
				<div class={styles.controlBar}>
					<For each={props.sides} keyed={(side) => side.side}>
						{(side) => (
							<span
								class={styles.controlShare}
								data-team={side().side}
								style={{ "flex-grow": String(shares()[side().index]) }}
								{...part("control-share")}
							>
								{Math.round(shares()[side().index] * 100)}%
							</span>
						)}
					</For>
				</div>
			</div>
			<ObjectiveChart reads={props.reads} sides={props.sides} />
		</section>
	);
}

function ObjectiveChart(props: {
	reads: BroadcastObjectiveRead[];
	sides: [MatchSide, MatchSide];
}) {
	const sorted = () => props.reads.toSorted((a, b) => a.t - b.t);
	const start = () => sorted()[0]?.t ?? 0;
	const duration = () => Math.max((sorted().at(-1)?.t ?? 0) - start(), 1);
	const plotBottom =
		CHART_HEIGHT - CHART_LABELS_HEIGHT - CHART_LANE_HEIGHT - CHART_LANE_GAP;
	const laneTop = plotBottom + CHART_LANE_GAP;

	const xAt = (t: number) => ((t - start()) / duration()) * CHART_WIDTH;
	const yAt = (count: number) =>
		CHART_PLOT_TOP +
		((FULL_COUNT - count) / FULL_COUNT) * (plotBottom - CHART_PLOT_TOP);
	const sideOfIndex = (index: 0 | 1) =>
		props.sides.find((side) => side.index === index)!.side;

	const ticks = () =>
		R.range(1, Math.floor(duration() / CHART_TICK_SECONDS) + 1).map(
			(multiple) => multiple * CHART_TICK_SECONDS,
		);

	return (
		<svg
			class={styles.chart}
			viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
			aria-hidden="true"
			{...part("objective-chart")}
		>
			{[0, 50, 100].map((count) => (
				<line
					class={styles.gridLine}
					x1={0}
					y1={yAt(count)}
					x2={CHART_WIDTH}
					y2={yAt(count)}
				/>
			))}
			<For each={props.sides} keyed={(side) => side.side}>
				{(side) => (
					<path
						class={styles.line}
						data-team={side().side}
						d={smoothLinePath(
							linePoints(sorted(), side().index).map(({ t, count }) => ({
								x: xAt(t),
								y: yAt(count),
							})),
							CHART_LINE_TOLERANCE,
						)}
						{...part("objective-line")}
					/>
				)}
			</For>
			<For each={controlSpans(sorted())} keyed={(span) => span.from}>
				{(span) => (
					<rect
						class={styles.lane}
						data-team={sideOfIndex(span().control)}
						x={xAt(span().from)}
						y={laneTop}
						width={xAt(span().to) - xAt(span().from)}
						height={CHART_LANE_HEIGHT}
						rx={CHART_LANE_HEIGHT / 2}
						{...part("control-lane")}
					/>
				)}
			</For>
			<For each={ticks()}>
				{(seconds) => (
					<text
						class={styles.tick}
						x={xAt(start() + seconds)}
						y={CHART_HEIGHT - 4}
						text-anchor={seconds === duration() ? "end" : "middle"}
					>
						{formatClock(seconds * 1000)}
					</text>
				)}
			</For>
		</svg>
	);
}

/** No ink known gives no `style` attribute, as an empty style object did in React. */
function inkStyle(ink: Parameters<typeof inkColorVars>[0]) {
	const vars = inkColorVars(ink);

	return Object.keys(vars).length > 0 ? (vars as JSX.CSSProperties) : undefined;
}

/** The game shown is `current`, it being the set's current one until its result is reported. */
function gameStatus({
	gameNumber,
	game,
	number,
}: {
	gameNumber: number | null;
	game: BroadcastGame;
	number: number;
}) {
	if (number === gameNumber) return "current";
	return game.winner !== null ? "played" : "upcoming";
}

/** Stretches of the game one team held the objective, a read's control lasting until the next read. */
function controlSpans(sorted: BroadcastObjectiveRead[]) {
	const spans: Array<{ from: number; to: number; control: 0 | 1 }> = [];

	for (let i = 0; i < sorted.length - 1; i++) {
		const { t, control } = sorted[i]!;
		const to = sorted[i + 1]!.t;
		if (control === null) continue;

		const last = spans.at(-1);
		if (last && last.control === control && last.to === t) {
			last.to = to;
		} else {
			spans.push({ from: t, to, control });
		}
	}

	return spans;
}

/** The team's counter at each read, an unreadable count carrying the last one read. */
function linePoints(sorted: BroadcastObjectiveRead[], index: 0 | 1) {
	const points: Array<{ t: number; count: number }> = [];
	let last: number | null = null;

	for (const read of sorted) {
		const count: number | null = read.score[index] ?? last;
		if (count === null) continue;

		points.push({ t: read.t, count });
		last = count;
	}

	return points;
}
