// twin-of: MapsScene.tsx@a2440cbd8726
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { Image, ModeImage, StageImage } from "~/components/Image";
import { useFitText } from "~/features/broadcast/broadcast-hooks";
import type {
	BroadcastGame,
	BroadcastMatch,
	BroadcastView,
} from "~/features/broadcast/broadcast-types";
import {
	combineStyles,
	type MatchSide,
	matchSides,
	roundLabel,
} from "~/features/broadcast/broadcast-utils";
import { Logo } from "~/features/broadcast/components/Logo";
import { SetLength } from "~/features/broadcast/components/SetLength";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { UNKNOWN_STAGE_IMAGE_URL } from "~/utils/urls";
import type { CastBroadcastState } from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import { HoldScene } from "./HoldScene";
import layout from "./MapsScene.layout.module.css";
import look from "./MapsScene.module.css";
import { SceneBackdrop } from "./SceneBackdrop";

const styles = combineStyles(look, layout);

const part = scenePart("maps");

/** Full screen between games: the set score and every game of the set with its map, who won it and which is next. */
export function MapsScene(props: {
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	return (
		<Show
			when={props.state.match}
			fallback={
				<HoldScene scene="maps" state={props.state} view={props.view} />
			}
		>
			{(match) => (
				<MapsOfMatch match={match()} state={props.state} view={props.view} />
			)}
		</Show>
	);
}

function MapsOfMatch(props: {
	match: BroadcastMatch;
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const progress = () => props.match.progress[props.view];
	const sides = () => matchSides(props.match, props.view, props.state);
	const currentMap = () =>
		progress().isOver ? null : progress().games[progress().gameNumber - 1]?.map;

	return (
		<div class={styles.maps}>
			<SceneBackdrop stageId={currentMap()?.stageId} />
			<header class={styles.header} {...part("header")}>
				<div class={styles.eyebrow} {...part("round")}>
					{roundLabel(props.match) || props.state.tournament.name} ·{" "}
					<SetLength match={props.match} />
				</div>
				<div class={styles.scoreline}>
					<HeaderTeam side={sides()[0]} />
					<div class={styles.scores} {...part("score")}>
						<span data-team={sides()[0].side}>{sides()[0].score}</span>
						<span class={styles.dash}>–</span>
						<span data-team={sides()[1].side}>{sides()[1].score}</span>
					</div>
					<HeaderTeam side={sides()[1]} />
				</div>
			</header>
			<ol
				class={styles.games}
				{...part("games")}
				style={
					{ "--count": String(progress().games.length) } as JSX.CSSProperties
				}
			>
				<For each={progress().games} keyed={false}>
					{(game, i) => (
						<GameCard
							game={game()}
							number={i + 1}
							isCurrent={!progress().isOver && progress().gameNumber === i + 1}
							isSkipped={progress().isOver && game().winner === null}
							isCounterpick={props.match.hasCounterpicks && i > 0}
							winner={
								sides().find((side) => side.index === game().winner) ?? null
							}
							style={{ "--i": String(i) } as JSX.CSSProperties}
						/>
					)}
				</For>
			</ol>
		</div>
	);
}

function HeaderTeam(props: { side: MatchSide }) {
	const { t } = useTranslation(["broadcast"]);
	const name = () => props.side.team?.name ?? t("broadcast:overlay.tbd");
	const nameRef = useFitText<HTMLSpanElement>({ text: name });

	return (
		<div
			class={styles.headerTeam}
			data-team={props.side.side}
			{...part("team")}
		>
			<Logo
				of={props.side.team}
				class={styles.headerLogo}
				{...part("team-logo")}
			/>
			<span ref={nameRef} class={styles.headerName} {...part("team-name")}>
				{name()}
			</span>
		</div>
	);
}

function GameCard(props: {
	game: BroadcastGame;
	number: number;
	isCurrent: boolean;
	/** The set ended before it. */
	isSkipped: boolean;
	/** Its map is picked by a team after the game before it. */
	isCounterpick: boolean;
	winner: MatchSide | null;
	style: JSX.CSSProperties;
}) {
	const { t } = useTranslation(["broadcast", "game-misc"]);

	return (
		<li
			class={styles.game}
			data-team={props.winner?.side}
			data-status={
				props.winner
					? "played"
					: props.isCurrent
						? "current"
						: props.isSkipped
							? "skipped"
							: "upcoming"
			}
			data-unknown={props.game.map ? undefined : "true"}
			style={props.style}
			{...part("game")}
		>
			<div class={styles.stage}>
				{props.game.map ? (
					<StageImage
						stageId={props.game.map.stageId}
						width={320}
						loading="eager"
						class={styles.stageImage}
						containerClassName={styles.stageImage}
					/>
				) : props.isSkipped ? null : (
					<Image
						path={UNKNOWN_STAGE_IMAGE_URL}
						alt=""
						width={320}
						height={180}
						loading="eager"
						class={styles.stageImage}
						containerClassName={styles.stageImage}
					/>
				)}
				<span class={styles.gameNumber} {...part("game-number")}>
					{props.number}
				</span>
			</div>
			<div class={styles.body}>
				<Show
					when={props.game.map}
					fallback={
						<span class={styles.stageName}>
							{props.isSkipped
								? t("broadcast:overlay.notPlayed")
								: props.isCounterpick
									? t("broadcast:overlay.counterpick")
									: t("broadcast:overlay.toBeDecided")}
						</span>
					}
				>
					{(map) => (
						<>
							<span class={styles.mode} {...part("mode")}>
								<ModeImage mode={map().mode} size={30} loading="eager" />
								{t(`game-misc:MODE_LONG_${map().mode}`)}
							</span>
							<span class={styles.stageName} {...part("stage")}>
								{t(`game-misc:STAGE_${map().stageId}`)}
							</span>
						</>
					)}
				</Show>
			</div>
			<Show
				when={props.winner}
				fallback={
					props.isCurrent ? (
						<div class={styles.upNext} {...part("up-next")}>
							{t("broadcast:overlay.upNext")}
						</div>
					) : null
				}
			>
				{(winner) => (
					<div class={styles.winner} {...part("winner")}>
						<Logo of={winner().team} class={styles.winnerLogo} />
						<span class={styles.winnerName}>
							{winner().team?.name ?? t("broadcast:overlay.tbd")}
						</span>
					</div>
				)}
			</Show>
		</li>
	);
}
