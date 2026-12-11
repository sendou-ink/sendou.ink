// twin-of: RostersScene.tsx@e62fd972d589
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { WeaponImage } from "~/components/Image";
import { useFitText } from "~/features/broadcast/broadcast-hooks";
import type {
	BroadcastPlayer,
	BroadcastView,
	BroadcastWeaponImages,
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
import type { CastBroadcastState } from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import { PlayerReading } from "./PlayerReading";
import layout from "./RostersScene.layout.module.css";
import look from "./RostersScene.module.css";
import { SceneBackdrop } from "./SceneBackdrop";

const styles = combineStyles(look, layout);

const part = scenePart("rosters");

/** Full screen before the set: both teams facing each other with their active rosters, the set score between them once it started. */
export function RostersScene(props: {
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const { t } = useTranslation(["broadcast"]);
	const sides = () =>
		props.state.match
			? matchSides(props.state.match, props.view, props.state)
			: null;
	const hasStarted = () =>
		props.state.match
			? props.state.match.progress[props.view].resultCount > 0
			: false;

	return (
		<div class={styles.rosters}>
			<SceneBackdrop />
			<header class={styles.header} {...part("header")}>
				<img
					class={styles.tournamentLogo}
					src={props.state.tournament.logoUrl}
					alt=""
					{...part("tournament-logo")}
				/>
				<div class={styles.headerText}>
					<div class={styles.tournamentName} {...part("tournament-name")}>
						{props.state.tournament.name}
					</div>
					<Show when={props.state.match}>
						{(match) => (
							<div class={styles.round} {...part("round")}>
								{roundLabel(match())}
								{roundLabel(match()) ? " · " : null}
								<span {...part("set-length")}>
									<SetLength match={match()} />
								</span>
							</div>
						)}
					</Show>
				</div>
			</header>
			<Show when={sides()}>
				{(shownSides) => (
					<div class={styles.teams} {...part("teams")}>
						<For each={shownSides()} keyed={(side) => side.side}>
							{(side) => (
								<RosterTeam
									side={side()}
									weaponImages={props.state.settings.weaponImages}
								/>
							)}
						</For>
						{hasStarted() ? (
							<div class={styles.score} {...part("score")}>
								<span data-team={shownSides()[0].side}>
									{shownSides()[0].score}
								</span>
								<span class={styles.dash}>–</span>
								<span data-team={shownSides()[1].side}>
									{shownSides()[1].score}
								</span>
							</div>
						) : (
							<div class={styles.versus} {...part("versus")}>
								<span>{t("broadcast:overlay.vs")}</span>
							</div>
						)}
					</div>
				)}
			</Show>
		</div>
	);
}

function RosterTeam(props: {
	side: MatchSide;
	weaponImages: BroadcastWeaponImages;
}) {
	const { t } = useTranslation(["broadcast"]);
	const players = () => props.side.team?.players ?? [];
	const name = () => props.side.team?.name ?? t("broadcast:overlay.tbd");
	const nameRef = useFitText<HTMLHeadingElement>({ text: name });

	return (
		<section class={styles.team} data-team={props.side.side} {...part("team")}>
			<div class={styles.teamHeader} {...part("team-header")}>
				<Logo
					of={props.side.team}
					class={styles.teamLogo}
					{...part("team-logo")}
				/>
				<div class={styles.teamTitle}>
					<h2 ref={nameRef} class={styles.teamName} {...part("team-name")}>
						{name()}
					</h2>
					{props.side.team?.seed ? (
						<span class={styles.seed} {...part("team-seed")}>
							{t("broadcast:overlay.seed", { seed: props.side.team.seed })}
						</span>
					) : null}
				</div>
			</div>
			<ul class={styles.players} {...part("players")}>
				<For each={players()} keyed={(player) => player.userId}>
					{(player, i) => (
						<Player
							player={player()}
							weaponImages={props.weaponImages}
							style={{ "--i": String(i()) } as JSX.CSSProperties}
						/>
					)}
				</For>
			</ul>
		</section>
	);
}

function Player(props: {
	player: BroadcastPlayer;
	weaponImages: BroadcastWeaponImages;
	style: JSX.CSSProperties;
}) {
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
				{props.player.name}
			</span>
			<span class={styles.weapons} {...part("player-weapons")}>
				<For each={props.player.weapons}>
					{(weaponSplId) => (
						<WeaponImage
							weaponSplId={weaponSplId}
							variant={props.weaponImages === "outlined" ? "badge" : "build"}
							size={72}
							loading="eager"
						/>
					)}
				</For>
			</span>
		</li>
	);
}
