// twin-of: TeamScene.tsx@d4a242254440
import type { JSX } from "@solidjs/web";
import { For, Match, Show, Switch } from "solid-js";
import { Flag } from "~/components/Flag";
import { ModeImage, StageImage, WeaponImage } from "~/components/Image";
import { LocaleTime } from "~/components/LocaleTime";
import { Placement } from "~/components/Placement";
import { useFitText } from "~/features/broadcast/broadcast-hooks";
import type {
	BroadcastMap,
	BroadcastPlayer,
	BroadcastView,
	BroadcastWeaponImages,
} from "~/features/broadcast/broadcast-types";
import {
	combineStyles,
	matchSides,
} from "~/features/broadcast/broadcast-utils";
import { Logo } from "~/features/broadcast/components/Logo";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	BroadcastPlayerResult,
	BroadcastTeamSet,
	BroadcastTeamShowcase,
	BroadcastTeamSpotlight,
	CastBroadcastState,
} from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import { HoldScene } from "./HoldScene";
import { PlayerReading } from "./PlayerReading";
import { SceneBackdrop } from "./SceneBackdrop";
import layout from "./TeamScene.layout.module.css";
import look from "./TeamScene.module.css";

const styles = combineStyles(look, layout);

const part = scenePart("team");

/** The latest sets shown, earlier ones are dropped. */
const MAX_SETS_SHOWN = 4;

/**
 * Full screen of one team, any team of the tournament: who they are, their record and run through the tournament so
 * far, how they did per mode and the showcase the producer picked (the maps they picked or the members' best
 * results). A team of the featured match is in its side's color.
 */
export function TeamScene(props: {
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const { t } = useTranslation(["broadcast"]);
	const viewSpotlight = () => props.state.team[props.view];
	const nameRef = useFitText<HTMLHeadingElement>({
		text: () => viewSpotlight()?.team.name ?? "",
	});

	return (
		<Show
			when={viewSpotlight()}
			fallback={
				<HoldScene scene="team" state={props.state} view={props.view} />
			}
		>
			{(spotlight) => {
				const team = () => spotlight().team;
				const record = () => spotlight().record;
				const side = () => {
					const match = props.state.match;

					return match
						? matchSides(match, props.view, props.state).find(
								(candidate) => candidate.team?.id === team().id,
							)?.side
						: undefined;
				};
				const hasShowcase = () => showcaseItemCount(spotlight().showcase) > 0;
				const hasSideInfo = () => spotlight().modes.length > 0 || hasShowcase();

				return (
					<div class={styles.teamScene} data-team={side()}>
						<SceneBackdrop />
						<header class={styles.header} {...part("header")}>
							<Logo of={team()} class={styles.logo} {...part("team-logo")} />
							<div class={styles.identity}>
								<div class={styles.eyebrow}>
									<span {...part("tournament-name")}>
										{props.state.tournament.name}
									</span>
									{team().seed ? (
										<span class={styles.seed} {...part("team-seed")}>
											{t("broadcast:overlay.seed", { seed: team().seed })}
										</span>
									) : null}
								</div>
								<h1 ref={nameRef} class={styles.name} {...part("team-name")}>
									{team().name}
								</h1>
							</div>
							<div class={styles.stats}>
								<Stat
									label={t("broadcast:overlay.sets")}
									wins={record().setWins}
									losses={record().setLosses}
								/>
								<Stat
									label={t("broadcast:overlay.maps")}
									wins={record().mapWins}
									losses={record().mapLosses}
								/>
							</div>
						</header>
						<div class={styles.body}>
							<div class={styles.column}>
								<section class={styles.section}>
									<SectionTitle>{t("broadcast:overlay.roster")}</SectionTitle>
									<ul class={styles.players}>
										<For
											each={team().players}
											keyed={(player) => player.userId}
										>
											{(player, i) => (
												<Player
													player={player()}
													weaponImages={props.state.settings.weaponImages}
													style={{ "--i": String(i()) } as JSX.CSSProperties}
												/>
											)}
										</For>
									</ul>
								</section>
								{hasSideInfo() ? (
									<Run sets={spotlight().sets} maxShown={MAX_SETS_SHOWN} />
								) : null}
							</div>
							<div class={styles.column}>
								{hasSideInfo() ? (
									<>
										{spotlight().modes.length > 0 ? (
											<Modes modes={spotlight().modes} />
										) : null}
										{hasShowcase() ? (
											<Showcase
												showcase={spotlight().showcase}
												players={team().players}
											/>
										) : null}
									</>
								) : (
									<Run sets={spotlight().sets} maxShown={MAX_SETS_SHOWN} />
								)}
							</div>
						</div>
					</div>
				);
			}}
		</Show>
	);
}

function Stat(props: { label: string; wins: number; losses: number }) {
	const total = () => props.wins + props.losses;

	return (
		<div class={styles.stat} {...part("stat")}>
			<span class={styles.statLabel} {...part("stat-label")}>
				{props.label}
			</span>
			<span class={styles.statValue} {...part("stat-value")}>
				{props.wins}–{props.losses}
			</span>
			<span class={styles.statShare} {...part("stat-share")}>
				{total() > 0 ? `${Math.round((props.wins / total()) * 100)}%` : "–"}
			</span>
		</div>
	);
}

function SectionTitle(props: { children: JSX.Element }) {
	return (
		<h2 class={styles.sectionTitle} {...part("section-title")}>
			{props.children}
		</h2>
	);
}

/** A card of the roster: the player's avatar with their name and weapons under it. */
function Player(props: {
	player: BroadcastPlayer;
	weaponImages: BroadcastWeaponImages;
	style: JSX.CSSProperties;
}) {
	const nameRef = useFitText<HTMLSpanElement>({
		text: () => props.player.name,
	});

	return (
		<li class={styles.player} style={props.style} {...part("player")}>
			<Show
				when={props.player.avatarUrl}
				fallback={<div class={styles.avatar} {...part("player-avatar")} />}
			>
				{(avatarUrl) => (
					<img
						class={styles.avatar}
						src={avatarUrl()}
						alt=""
						{...part("player-avatar")}
					/>
				)}
			</Show>
			<span class={styles.playerName} {...part("player-name")}>
				<PlayerReading
					name={props.player.name}
					class={styles.playerReading}
					{...part("player-reading")}
				/>
				<Show when={props.player.country}>
					{(country) => <Flag countryCode={country()} tiny />}
				</Show>
				<span ref={nameRef} class={styles.playerNameText}>
					{props.player.name}
				</span>
			</span>
			<span class={styles.weapons} {...part("player-weapons")}>
				<For each={props.player.weapons}>
					{(weaponSplId) => (
						<WeaponImage
							weaponSplId={weaponSplId}
							variant={props.weaponImages === "outlined" ? "badge" : "build"}
							size={44}
							loading="eager"
						/>
					)}
				</For>
			</span>
		</li>
	);
}

function Run(props: {
	sets: BroadcastTeamSet[];
	/** The latest ones are shown. */
	maxShown: number;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<section class={styles.section}>
			<SectionTitle>{t("broadcast:overlay.tournamentPath")}</SectionTitle>
			{props.sets.length === 0 ? (
				<p class={styles.empty}>{t("broadcast:overlay.noSetsYet")}</p>
			) : (
				<ol class={styles.sets}>
					<For
						each={props.sets.slice(-props.maxShown)}
						keyed={(set) => set.matchId}
					>
						{(set, i) => (
							<SetRow
								set={set()}
								style={{ "--i": String(i()) } as JSX.CSSProperties}
							/>
						)}
					</For>
				</ol>
			)}
		</section>
	);
}

function SetRow(props: { set: BroadcastTeamSet; style: JSX.CSSProperties }) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<li
			class={styles.set}
			data-status={props.set.status}
			style={props.style}
			{...part("set")}
		>
			<span class={styles.setScore} {...part("set-score")}>
				{props.set.status === "upcoming"
					? t("broadcast:overlay.upNext")
					: `${props.set.scores[0]}–${props.set.scores[1]}`}
			</span>
			<div class={styles.setInfo}>
				<span class={styles.setRound} {...part("set-round")}>
					{[
						props.set.status === "live" ? t("broadcast:overlay.next") : null,
						props.set.roundLabel,
					]
						.filter(Boolean)
						.join(" · ")}
				</span>
				<span class={styles.setOpponent} {...part("set-opponent")}>
					<span class={styles.versus}>{t("broadcast:overlay.vs")}</span>
					<Logo of={props.set.opponent} class={styles.opponentLogo} />
					{typeof props.set.opponent?.seed === "number" ? (
						<span class={styles.opponentSeed} {...part("set-opponent-seed")}>
							{props.set.opponent.seed}
						</span>
					) : null}
					<span class={styles.opponentName}>
						{props.set.opponent?.name ?? t("broadcast:overlay.tbd")}
					</span>
				</span>
			</div>
			<ol class={styles.setGames} {...part("set-games")}>
				<For each={props.set.games} keyed={false}>
					{(game) => (
						<li
							class={styles.setGame}
							data-result={game().isWin ? "win" : "loss"}
							{...part("set-game")}
						>
							<ModeImage mode={game().mode} size={24} loading="eager" />
						</li>
					)}
				</For>
			</ol>
		</li>
	);
}

function Modes(props: { modes: BroadcastTeamSpotlight["modes"] }) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<section class={styles.section}>
			<SectionTitle>{t("broadcast:overlay.modes")}</SectionTitle>
			<ul class={styles.modes}>
				<For each={props.modes} keyed={(modeRecord) => modeRecord.mode}>
					{(modeRecord) => (
						<li class={styles.mode} {...part("mode-record")}>
							<ModeImage mode={modeRecord().mode} size={36} loading="eager" />
							<span>
								{modeRecord().wins}–{modeRecord().losses}
							</span>
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}

function showcaseItemCount(showcase: BroadcastTeamShowcase) {
	return showcase.type === "mapPool"
		? showcase.maps.length
		: showcase.results.length;
}

function Showcase(props: {
	showcase: BroadcastTeamShowcase;
	players: BroadcastPlayer[];
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<Switch>
			<Match when={props.showcase.type === "mapPool" ? props.showcase : null}>
				{(showcase) => <MapPool mapPool={showcase().maps} />}
			</Match>
			<Match
				when={props.showcase.type === "seriesResults" ? props.showcase : null}
			>
				{(showcase) => (
					<Results
						title={t("broadcast:overlay.seriesResults", {
							series: showcase().seriesName,
						})}
						results={showcase().results}
						players={props.players}
					/>
				)}
			</Match>
			<Match
				when={
					props.showcase.type === "highlightedResults" ? props.showcase : null
				}
			>
				{(showcase) => (
					<Results
						title={t("broadcast:overlay.highlightedResults")}
						results={showcase().results}
						players={props.players}
					/>
				)}
			</Match>
		</Switch>
	);
}

/** The members' best results, a row per event with who of the members got it. */
function Results(props: {
	title: string;
	results: BroadcastPlayerResult[];
	players: BroadcastPlayer[];
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<section class={styles.section}>
			<SectionTitle>{props.title}</SectionTitle>
			<ol class={styles.results} {...part("results")}>
				<For
					each={props.results}
					keyed={(result) => `${result.eventName}-${result.userIds.join(",")}`}
				>
					{(result, i) => (
						<li
							class={styles.result}
							data-podium={
								result().placement <= 3 ? result().placement : undefined
							}
							style={{ "--i": String(i()) } as JSX.CSSProperties}
							{...part("result")}
						>
							<Logo
								of={{ name: result().eventName, logoUrl: result().logoUrl }}
								class={styles.resultLogo}
								{...part("result-logo")}
							/>
							<div class={styles.resultInfo}>
								<span class={styles.resultEvent} {...part("result-event")}>
									{result().eventName}
								</span>
								<span class={styles.resultMeta} {...part("result-meta")}>
									<LocaleTime
										date={new Date(result().startTime)}
										options={{ month: "short", year: "numeric" }}
										inline
									/>
									<span class={styles.resultPlayers}>
										{result()
											.userIds.map(
												(userId) =>
													props.players.find(
														(player) => player.userId === userId,
													)?.name,
											)
											.filter(Boolean)
											.join(", ")}
									</span>
								</span>
							</div>
							<span
								class={styles.resultPlacement}
								{...part("result-placement")}
							>
								<span class={styles.resultPlace}>
									<Placement placement={result().placement} textOnly />
								</span>
								{result().participantCount ? (
									<span class={styles.resultOf}>
										{t("broadcast:overlay.ofTeams", {
											count: result().participantCount,
										})}
									</span>
								) : null}
							</span>
						</li>
					)}
				</For>
			</ol>
		</section>
	);
}

function MapPool(props: { mapPool: BroadcastMap[] }) {
	const { t } = useTranslation(["broadcast", "game-misc", "common"]);

	return (
		<section class={styles.section}>
			<SectionTitle>{t("broadcast:overlay.mapPool")}</SectionTitle>
			<ul class={styles.mapPool} {...part("map-pool")}>
				<For each={props.mapPool} keyed={(map) => `${map.mode}-${map.stageId}`}>
					{(map, i) => (
						<li
							class={styles.map}
							style={{ "--i": String(i()) } as JSX.CSSProperties}
							{...part("map")}
						>
							<div class={styles.mapThumbnail}>
								<StageImage
									stageId={map().stageId}
									width={200}
									loading="eager"
									class={styles.mapImage}
									containerClassName={styles.mapImage}
								/>
								<span class={styles.mapMode} {...part("map-mode")}>
									{t(`common:modes.short.${map().mode}`)}
								</span>
							</div>
							<span class={styles.mapName} {...part("map-name")}>
								{t(`game-misc:STAGE_${map().stageId}`)}
							</span>
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}
