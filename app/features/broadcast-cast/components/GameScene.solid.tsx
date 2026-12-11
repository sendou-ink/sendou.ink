// twin-of: GameScene.tsx@183f18c06296
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { ModeImage, StageImage } from "~/components/Image";
import { Mic } from "~/components/icons/lucide";
import type {
	BroadcastMap,
	BroadcastView,
} from "~/features/broadcast/broadcast-types";
import {
	combineStyles,
	gameInk,
	inkColorVars,
	type MatchSide,
	matchSides,
	roundLabel,
} from "~/features/broadcast/broadcast-utils";
import { Logo } from "~/features/broadcast/components/Logo";
import { SetLength } from "~/features/broadcast/components/SetLength";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CastBroadcastState } from "../broadcast-cast-types";
import { pronounsLabel, scenePart } from "../broadcast-cast-utils";
import layout from "./GameScene.layout.module.css";
import look from "./GameScene.module.css";
import { PlayerReading } from "./PlayerReading";
import { Ticker } from "./Ticker";

const styles = combineStyles(look, layout);

const part = scenePart("game");

/**
 * Over the game feed, clear of the game's own HUD: the round and casters in the top left corner, each new game's map
 * under them for its first seconds, and a bar along the bottom with the teams in the game's ink colors, their set
 * scores and rosters, the other matches' ticker scrolling between them. The left team is Alpha, as on the game's HUD.
 */
export function GameScene(props: {
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const progress = () => props.state.match?.progress[props.view];
	// a new game shows its map again
	const mapIntroKey = () => {
		const current = progress();
		if (!current?.currentMap) return undefined;

		return `${current.gameNumber}-${current.currentMap.mode}-${current.currentMap.stageId}`;
	};

	return (
		<>
			<div class={styles.corner}>
				<InfoCard state={props.state} />
				<Show when={mapIntroKey()} keyed>
					{(_key) => (
						<MapIntro
							map={progress()!.currentMap!}
							gameNumber={progress()!.gameNumber}
						/>
					)}
				</Show>
			</div>
			{props.state.match || props.state.otherMatches.length > 0 ? (
				<div
					class={styles.scoreboard}
					style={inkStyle(gameInk(props.state, props.view))}
					{...part("scoreboard")}
				>
					<Show when={props.state.match}>
						{(match) => (
							<For
								each={matchSides(match(), props.view, props.state)}
								keyed={(side) => side.side}
							>
								{(side) => <TeamPanel side={side()} />}
							</For>
						)}
					</Show>
					<Ticker
						matches={props.state.otherMatches}
						variant="bar"
						class={styles.ticker}
					/>
				</div>
			) : null}
		</>
	);
}

function InfoCard(props: { state: CastBroadcastState }) {
	return (
		<div class={styles.infoCard} {...part("info-bar")}>
			<div class={styles.tournamentLogoFrame}>
				<img
					class={styles.tournamentLogo}
					src={props.state.tournament.logoUrl}
					alt=""
					{...part("tournament-logo")}
				/>
			</div>
			<div class={styles.infoRows}>
				<div class={styles.roundRow} {...part("round")}>
					<span class={styles.roundName}>
						{props.state.match
							? roundLabel(props.state.match) || props.state.tournament.name
							: props.state.tournament.name}
					</span>
					<Show when={props.state.match}>
						{(match) => (
							<span class={styles.setLength} {...part("set-length")}>
								<SetLength match={match()} />
							</span>
						)}
					</Show>
				</div>
				{props.state.casters.length > 0 ? (
					<div class={styles.castersRow} {...part("casters")}>
						<Mic class={styles.micIcon} />
						<For each={props.state.casters} keyed={(caster) => caster.userId}>
							{(caster) => (
								<span class={styles.caster} {...part("caster")}>
									<span class={styles.casterName} {...part("caster-name")}>
										{caster().name}
									</span>
									{caster().pronouns || caster().customUrl ? (
										<span
											class={styles.casterDetails}
											data-alternating={
												(caster().pronouns && caster().customUrl) || undefined
											}
										>
											{caster().pronouns ? (
												<span
													class={styles.pronouns}
													{...part("caster-pronouns")}
												>
													{pronounsLabel(caster().pronouns!)}
												</span>
											) : null}
											{caster().customUrl ? (
												<span class={styles.url} {...part("caster-url")}>
													{`/u/${caster().customUrl}`}
												</span>
											) : null}
										</span>
									) : null}
								</span>
							)}
						</For>
					</div>
				) : null}
			</div>
		</div>
	);
}

function MapIntro(props: { map: BroadcastMap; gameNumber: number }) {
	const { t } = useTranslation(["broadcast", "game-misc"]);

	return (
		<div class={styles.mapIntro} {...part("map-intro")}>
			<StageImage
				stageId={props.map.stageId}
				width={480}
				loading="eager"
				class={styles.mapIntroImage}
				containerClassName={styles.mapIntroImage}
			/>
			<div class={styles.mapIntroText}>
				<span class={styles.mapIntroGame} {...part("game-number")}>
					{t("broadcast:overlay.game", { number: props.gameNumber })}
				</span>
				<span class={styles.mapIntroMode} {...part("mode")}>
					<ModeImage mode={props.map.mode} size={28} loading="eager" />
					{t(`game-misc:MODE_LONG_${props.map.mode}`)}
				</span>
				<span class={styles.mapIntroStage} {...part("stage")}>
					{t(`game-misc:STAGE_${props.map.stageId}`)}
				</span>
			</div>
		</div>
	);
}

function TeamPanel(props: { side: MatchSide }) {
	const { t } = useTranslation(["broadcast"]);
	const players = () => props.side.team?.players ?? [];

	return (
		<div
			class={styles.team}
			data-team={props.side.side}
			data-winner={props.side.isWinner ? "true" : undefined}
			data-loser={props.side.isLoser ? "true" : undefined}
			{...part("team")}
		>
			{players().length > 0 ? (
				<ul class={styles.roster} {...part("roster")}>
					<For each={players()} keyed={(player) => player.userId}>
						{(player, i) => (
							<li
								class={styles.player}
								style={{ "--i": String(i()) } as JSX.CSSProperties}
								{...part("player")}
							>
								<span {...part("player-name")}>{player().name}</span>
								<PlayerReading
									name={player().name}
									class={styles.playerReading}
									{...part("player-reading")}
								/>
							</li>
						)}
					</For>
				</ul>
			) : null}
			<div class={styles.nameplate} {...part("nameplate")}>
				<div class={styles.logoCell}>
					<Logo
						of={props.side.team}
						class={styles.teamLogo}
						{...part("team-logo")}
					/>
				</div>
				<div class={styles.teamTitle} {...part("team-title")}>
					{typeof props.side.team?.seed === "number" ? (
						<span class={styles.seed} {...part("team-seed")}>
							{props.side.team.seed}
						</span>
					) : null}
					<span class={styles.teamName} {...part("team-name")}>
						{props.side.team?.name ?? t("broadcast:overlay.tbd")}
					</span>
				</div>
				<div class={styles.score} {...part("team-score")}>
					<span class={styles.scoreEntrance}>
						{/* remounts to pop when the score changes */}
						<Show when={String(props.side.score)} keyed>
							{(score) => <span class={styles.scoreValue}>{score}</span>}
						</Show>
					</span>
				</div>
			</div>
		</div>
	);
}

/** No ink known gives no `style` attribute, as an empty style object did in React. */
function inkStyle(ink: Parameters<typeof inkColorVars>[0]) {
	const vars = inkColorVars(ink);

	return Object.keys(vars).length > 0 ? (vars as JSX.CSSProperties) : undefined;
}
