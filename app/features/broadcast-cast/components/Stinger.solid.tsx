// twin-of: Stinger.tsx@975a82b0a60f
import type { JSX } from "@solidjs/web";
import { onSettled, Show } from "solid-js";
import type {
	BroadcastMatch,
	BroadcastStingerVariant,
	BroadcastView,
} from "~/features/broadcast/broadcast-types";
import {
	combineStyles,
	type MatchSide,
	matchSides,
	roundLabel,
	viewState,
} from "~/features/broadcast/broadcast-utils";
import { Logo } from "~/features/broadcast/components/Logo";
import { SetLength } from "~/features/broadcast/components/SetLength";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { CAST_PRODUCER_RULES } from "../broadcast-cast-constants";
import type { CastBroadcastState, CastScene } from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import layout from "./Stinger.layout.module.css";
import look from "./Stinger.module.css";

const styles = combineStyles(look, layout);

const part = scenePart("stinger");

// a theme turning the animations off would otherwise leave the stinger covering the screen for good
const STINGER_FALLBACK_MS = 10_000;

/** In stacking order, the first two team colored. The default design shows only those, custom CSS can show the rest. */
const PANELS: Array<"a" | "b" | null> = [
	"a",
	"b",
	null,
	null,
	null,
	null,
	null,
	null,
];

/** Rows drifting behind the tournament's title card, each its text this many times over. */
const TITLE_BACKDROP_ROW_COUNT = 3;
const TITLE_BACKDROP_REPEATS = 4;

/**
 * Full screen transition replacing a pre-rendered stinger video, in `data-variant`: going into or out of the game the
 * featured match's teams, otherwise (and without a match) a title card of the tournament. Calls `onCovered`
 * once nothing of the scene underneath shows, the moment to change it, and `onDone` once the new scene is revealed.
 * Its timing is all CSS, scaled by `--bc-stinger-duration` and placed by `--bc-stinger-covered-at`/`--bc-stinger-reveal-at`/`--bc-stinger-entrance-at`.
 */
export function Stinger(props: {
	/** The state going on air. */
	state: CastBroadcastState;
	view: BroadcastView;
	/** The scene the stinger covers. */
	fromScene: CastScene;
	variant?: BroadcastStingerVariant;
	onCovered: () => void;
	onDone: () => void;
}) {
	onSettled(() => {
		const timeout = setTimeout(() => {
			props.onCovered();
			props.onDone();
		}, STINGER_FALLBACK_MS);
		return () => clearTimeout(timeout);
	});

	const variant = () =>
		props.variant ??
		(isIntoOrOutOfGame(props.fromScene, props.state[props.view].scene)
			? "teams"
			: "tournament");
	const shown = () => viewState(props.state, props.view);
	const teamsMatch = () => (variant() === "teams" ? shown().match : null);

	return (
		<div
			class={styles.stinger}
			data-variant={teamsMatch() ? "teams" : "tournament"}
			{...part("stinger")}
			onAnimationEnd={(event) => {
				if (event.target === event.currentTarget) props.onDone();
			}}
		>
			<span
				class={styles.coverClock}
				onAnimationEnd={(event) => {
					event.stopPropagation();
					props.onCovered();
				}}
			/>
			<Panels />
			<Show when={teamsMatch()} fallback={<TitleCard state={props.state} />}>
				{(match) => (
					<TeamsCard state={shown()} view={props.view} match={match()} />
				)}
			</Show>
		</div>
	);
}

/** The full screen shapes covering the scene, team colored ones carry the team in `data-team`. */
function Panels() {
	return PANELS.map((team, i) => (
		<div
			class={styles.panel}
			data-team={team ?? undefined}
			data-index={i}
			style={
				{
					"--i": String(i),
					"--j": String(PANELS.length - 1 - i),
				} as JSX.CSSProperties
			}
			{...part("stinger-panel")}
		/>
	));
}

/** The teams facing each other over a header with the tournament, which going into the game also has the round. */
function TeamsCard(props: {
	state: CastBroadcastState;
	view: BroadcastView;
	match: BroadcastMatch;
}) {
	const { t } = useTranslation(["broadcast"]);
	const sides = () => matchSides(props.match, props.view, props.state);
	const showScores = () => props.match.progress[props.view].resultCount > 0;

	return (
		<div class={styles.card} {...part("stinger-card")}>
			<div class={styles.teams} {...part("stinger-teams")}>
				<StingerTeam side={sides()[0]} showScore={showScores()} />
				<span class={styles.versus} {...part("stinger-vs")}>
					{t("broadcast:overlay.vs")}
				</span>
				<StingerTeam side={sides()[1]} showScore={showScores()} />
			</div>
			<StingerHeader
				state={props.state}
				match={props.match}
				showRound={props.state[props.view].scene === "game"}
			/>
		</div>
	);
}

/**
 * The tournament's logo and name on the theme's own colors instead of the teams', drifting behind in rows its name
 * alternating with its organization's.
 */
function TitleCard(props: { state: CastBroadcastState }) {
	const backdropRow = (row: number) => {
		const { name, organizationName } = props.state.tournament;
		const text = organizationName && row % 2 === 1 ? organizationName : name;

		return Array.from({ length: TITLE_BACKDROP_REPEATS }, () => text).join(
			" · ",
		);
	};

	return (
		<div class={styles.card} {...part("stinger-card")}>
			<div
				class={styles.titleBackdrop}
				aria-hidden="true"
				{...part("stinger-title-backdrop")}
			>
				{Array.from({ length: TITLE_BACKDROP_ROW_COUNT }, (_, row) => (
					<div
						class={styles.titleBackdropRow}
						data-index={row}
						{...part("stinger-title-backdrop-row")}
					>
						{backdropRow(row)}
					</div>
				))}
			</div>
			<div class={styles.titleCard} {...part("stinger-title-card")}>
				<img
					class={styles.titleCardLogo}
					src={props.state.tournament.logoUrl}
					alt=""
					{...part("stinger-tournament-logo")}
				/>
				<div class={styles.titleCardName} {...part("stinger-tournament-name")}>
					{props.state.tournament.name}
				</div>
			</div>
		</div>
	);
}

function StingerHeader(props: {
	state: CastBroadcastState;
	match: BroadcastMatch;
	showRound: boolean;
}) {
	return (
		<div class={styles.header} {...part("stinger-header")}>
			<img
				class={styles.headerLogo}
				src={props.state.tournament.logoUrl}
				alt=""
				{...part("stinger-tournament-logo")}
			/>
			<div class={styles.headerText}>
				<div class={styles.tournamentName} {...part("stinger-tournament-name")}>
					{props.state.tournament.name}
				</div>
				{props.showRound ? (
					<div class={styles.round} {...part("stinger-round")}>
						{roundLabel(props.match)}
						<span class={styles.setLength} {...part("stinger-set-length")}>
							<SetLength match={props.match} />
						</span>
					</div>
				) : null}
			</div>
		</div>
	);
}

function StingerTeam(props: { side: MatchSide; showScore: boolean }) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<div
			class={styles.team}
			data-team={props.side.side}
			{...part("stinger-team")}
		>
			<Logo
				of={props.side.team}
				class={styles.teamLogo}
				{...part("stinger-team-logo")}
			/>
			<span class={styles.teamName} {...part("stinger-team-name")}>
				{props.side.team?.name ?? t("broadcast:overlay.tbd")}
			</span>
			{props.showScore ? (
				<span class={styles.teamScore} {...part("stinger-team-score")}>
					{props.side.score}
				</span>
			) : null}
		</div>
	);
}

function isIntoOrOutOfGame(fromScene: CastScene, toScene: CastScene) {
	return (
		fromScene === CAST_PRODUCER_RULES.gameScene ||
		toScene === CAST_PRODUCER_RULES.gameScene
	);
}
