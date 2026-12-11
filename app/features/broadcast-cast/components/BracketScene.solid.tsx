// twin-of: BracketScene.tsx@380c3b0cbc68
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { useCamera } from "~/features/broadcast/broadcast-hooks";
import type { BroadcastView } from "~/features/broadcast/broadcast-types";
import { combineStyles } from "~/features/broadcast/broadcast-utils";
import { Logo } from "~/features/broadcast/components/Logo";
import { groupNumberToLetters } from "~/features/tournament-bracket/tournament-bracket-utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	BroadcastBracket,
	BroadcastBracketMatch,
	BroadcastBracketRound,
	BroadcastBracketSide,
	BroadcastRoundRobinBracket,
	BroadcastSwissBracket,
	CastBroadcastState,
} from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import layout from "./BracketScene.layout.module.css";
import look from "./BracketScene.module.css";
import { HoldScene } from "./HoldScene";
import { SceneBackdrop } from "./SceneBackdrop";

const styles = combineStyles(look, layout);

const part = scenePart("bracket");

const SWISS_MIN_COLUMNS = 3;
const SWISS_MAX_COLUMNS = 6;
const SWISS_MAX_ROWS = 8;

/**
 * Full screen of a single or double elimination bracket, the part of it the producer focused on: by default the rounds
 * still being played. Or of a round robin or Swiss group: its standings next to its rounds (Swiss: the round being
 * played, its matches pooled by the teams' records). Scaled to fill the screen along
 * with its header, then zoomed in on the featured match (and its teams' standings) after a moment, leaving the
 * header out of view.
 */
export function BracketScene(props: {
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const { t } = useTranslation(["broadcast"]);
	const viewBracket = () => props.state.bracket[props.view];
	const cameraRef = useCamera<HTMLDivElement>({
		content: viewBracket,
		zoomTarget: "[data-featured]",
		zoomedOut: "header",
	});

	return (
		<Show
			when={(() => {
				const current = viewBracket();
				return current && !isEmpty(current) ? current : null;
			})()}
			fallback={
				<HoldScene scene="bracket" state={props.state} view={props.view} />
			}
		>
			{(bracket) => (
				<div class={styles.bracket}>
					<SceneBackdrop />
					<div class={styles.stage}>
						<div ref={cameraRef} class={styles.camera}>
							<header class={styles.header} {...part("header")}>
								<img
									class={styles.tournamentLogo}
									src={props.state.tournament.logoUrl}
									alt=""
									{...part("tournament-logo")}
								/>
								<div class={styles.headerText}>
									<div
										class={styles.tournamentName}
										{...part("tournament-name")}
									>
										{props.state.tournament.name}
									</div>
									<h1 class={styles.bracketName} {...part("bracket-name")}>
										{bracket().name}
										{(() => {
											const current = bracket();
											return current.type !== "elimination" &&
												typeof current.groupNumber === "number" ? (
												<span class={styles.groupName} {...part("group-name")}>
													{t("broadcast:overlay.group", {
														group: groupNumberToLetters(current.groupNumber),
													})}
												</span>
											) : null;
										})()}
									</h1>
								</div>
							</header>
							<Show
								when={(() => {
									const current = bracket();
									return current.type === "round_robin" ||
										current.type === "swiss"
										? current
										: null;
								})()}
								fallback={
									<div class={styles.sides}>
										<For
											each={(() => {
												const current = bracket();
												return current.type === "elimination"
													? current.sides
													: [];
											})()}
											keyed={(side) => side.type}
										>
											{(side) => <Side side={side()} state={props.state} />}
										</For>
									</div>
								}
							>
								{(group) => <Group group={group()} state={props.state} />}
							</Show>
						</div>
					</div>
				</div>
			)}
		</Show>
	);
}

function Side(props: {
	side: BroadcastBracketSide;
	state: Pick<CastBroadcastState, "swapSides">;
}) {
	return (
		<section
			class={styles.side}
			data-side={props.side.type}
			style={{ "--slots": String(props.side.slotCount) } as JSX.CSSProperties}
			{...part("side")}
		>
			<For each={props.side.rounds} keyed={(round) => round.id}>
				{(round) => <Round round={round()} state={props.state} />}
			</For>
		</section>
	);
}

function Round(props: {
	round: BroadcastBracketRound;
	state: Pick<CastBroadcastState, "swapSides">;
}) {
	const slots = () =>
		props.round.matches.map((match, matchIdx) => ({
			match,
			key: match?.id ?? `bye-${matchIdx}`,
		}));

	return (
		<div
			class={styles.round}
			data-connector={props.round.connector ?? undefined}
			{...part("round")}
		>
			<div class={styles.roundName} {...part("round-name")}>
				{props.round.name}
			</div>
			<ol class={styles.slots}>
				<For each={slots()} keyed={(slot) => slot.key}>
					{(slot) => (
						<li
							class={styles.slot}
							data-bye={slot().match ? undefined : "true"}
							data-fed={slot().match?.isFed ? "true" : undefined}
						>
							<Show when={slot().match}>
								{(match) => <Match match={match()} state={props.state} />}
							</Show>
						</li>
					)}
				</For>
			</ol>
		</div>
	);
}

function Group(props: {
	group: BroadcastRoundRobinBracket | BroadcastSwissBracket;
	state: Pick<CastBroadcastState, "swapSides">;
}) {
	const { t } = useTranslation(["broadcast"]);
	const featuredMatch = () => {
		const group = props.group;
		const matches =
			group.type === "swiss"
				? group.pools.flatMap((pool) => pool.matches)
				: group.rounds.flatMap((round) => round.matches);

		return matches.find((match) => match.isFeatured);
	};
	const runs = () =>
		props.group.standings.map((run, runIdx) => ({
			run,
			runIdx,
			key: run.standings[0]?.team.id ?? runIdx,
		}));

	return (
		<div class={styles.group}>
			<section class={styles.standings} {...part("standings")}>
				<div class={styles.standingsHeader}>
					<span class={styles.standingSets}>{t("broadcast:overlay.sets")}</span>
					<span class={styles.standingMaps}>{t("broadcast:overlay.maps")}</span>
				</div>
				<For each={runs()} keyed={(entry) => entry.key}>
					{(entry) => (
						<ol
							class={styles.standingsList}
							data-cut-above={entry().run.hiddenAbove > 0 ? "true" : undefined}
							data-cut-below={
								entry().runIdx < props.group.standings.length - 1 ||
								props.group.standingsHiddenBelow > 0
									? "true"
									: undefined
							}
						>
							<For
								each={entry().run.standings}
								keyed={(standing) => standing.team.id}
							>
								{(standing) => {
									const featuredIndex = () =>
										featuredMatch()?.teams.findIndex(
											(team) => team?.id === standing().team.id,
										) ?? -1;

									return (
										<li
											class={styles.standing}
											data-featured={
												featuredIndex() !== -1 ? "true" : undefined
											}
											data-team={
												featuredIndex() === -1
													? undefined
													: featuredSide(featuredIndex() as 0 | 1, props.state)
											}
											{...part("standing")}
										>
											<span
												class={styles.placement}
												{...part("standing-placement")}
											>
												{standing().placement}
											</span>
											<Logo
												of={standing().team}
												class={styles.standingLogo}
												{...part("team-logo")}
											/>
											{typeof standing().team.seed === "number" ? (
												<span class={styles.seed} {...part("team-seed")}>
													{standing().team.seed}
												</span>
											) : null}
											<span class={styles.standingName} {...part("team-name")}>
												{standing().team.name}
											</span>
											<span
												class={styles.standingSets}
												{...part("standing-sets")}
											>
												{standing().setWins}–{standing().setLosses}
											</span>
											<span
												class={styles.standingMaps}
												{...part("standing-maps")}
											>
												{standing().mapWins}–{standing().mapLosses}
											</span>
										</li>
									);
								}}
							</For>
						</ol>
					)}
				</For>
			</section>
			<Show
				when={props.group.type === "swiss" ? props.group : null}
				fallback={
					<section class={styles.groupRounds}>
						<For
							each={
								props.group.type === "round_robin" ? props.group.rounds : []
							}
							keyed={(round) => round.id}
						>
							{(round) => (
								<GroupRow
									name={t("broadcast:overlay.round", {
										number: round().number,
									})}
									matches={round().matches}
									state={props.state}
								/>
							)}
						</For>
					</section>
				}
			>
				{(group) => <SwissRound group={group()} state={props.state} />}
			</Show>
		</div>
	);
}

function SwissRound(props: {
	group: BroadcastSwissBracket;
	state: Pick<CastBroadcastState, "swapSides">;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<section
			class={styles.groupRounds}
			data-pools="true"
			style={
				{
					"--columns": String(swissColumnCount(props.group)),
				} as JSX.CSSProperties
			}
		>
			{props.group.roundNumber !== null ? (
				<div class={styles.swissRoundName} {...part("swiss-round")}>
					{t("broadcast:overlay.roundOf", {
						number: props.group.roundNumber,
						count: props.group.roundCount,
					})}
				</div>
			) : null}
			<For
				each={props.group.pools}
				keyed={(pool) => `${pool.wins}-${pool.losses}`}
			>
				{(pool) => (
					<GroupRow
						name={`${pool().wins}–${pool().losses}`}
						matches={pool().matches}
						state={props.state}
					/>
				)}
			</For>
		</section>
	);
}

/** Matches of a round robin round or of a Swiss round's record pool, under its name. */
function GroupRow(props: {
	name: string;
	matches: BroadcastBracketMatch[];
	state: Pick<CastBroadcastState, "swapSides">;
}) {
	return (
		<div class={styles.groupRound} {...part("round")}>
			<div class={styles.roundName} {...part("round-name")}>
				{props.name}
			</div>
			<ol class={styles.groupMatches}>
				<For each={props.matches} keyed={(match) => match.id}>
					{(match) => (
						<li>
							<Match match={match()} state={props.state} />
						</li>
					)}
				</For>
			</ol>
		</div>
	);
}

function Match(props: {
	match: BroadcastBracketMatch;
	state: Pick<CastBroadcastState, "swapSides">;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<div
			class={styles.match}
			data-status={matchStatus(props.match)}
			data-featured={props.match.isFeatured ? "true" : undefined}
			{...part("match")}
		>
			{([0, 1] as const).map((index) => {
				const team = () => props.match.teams[index];

				return (
					<div
						class={styles.team}
						data-result={
							props.match.winner === null
								? undefined
								: props.match.winner === index
									? "win"
									: "loss"
						}
						// the featured match's teams in the colors of their sides on the other scenes
						data-team={
							props.match.isFeatured
								? featuredSide(index, props.state)
								: undefined
						}
						data-tbd={team() ? undefined : "true"}
						{...part("team")}
					>
						<Show when={team()} fallback={<span class={styles.logo} />}>
							{(shownTeam) => (
								<Logo
									of={shownTeam()}
									class={styles.logo}
									{...part("team-logo")}
								/>
							)}
						</Show>
						{typeof team()?.seed === "number" ? (
							<span class={styles.seed} {...part("team-seed")}>
								{team()?.seed}
							</span>
						) : null}
						<span class={styles.name} {...part("team-name")}>
							{team()?.name ?? t("broadcast:overlay.tbd")}
						</span>
						<span class={styles.score} {...part("team-score")}>
							{props.match.scores?.[index]}
						</span>
					</div>
				);
			})}
		</div>
	);
}

function matchStatus(match: BroadcastBracketMatch) {
	if (match.winner !== null) return "over";
	if (match.scores) return "ongoing";
	if (match.teams[0] && match.teams[1]) return "ready";

	return "waiting";
}

function featuredSide(
	index: 0 | 1,
	state: Pick<CastBroadcastState, "swapSides">,
): "a" | "b" {
	return (index === 0) !== state.swapSides ? "a" : "b";
}

function isEmpty(bracket: BroadcastBracket) {
	switch (bracket.type) {
		case "round_robin":
			return bracket.rounds.length === 0;
		case "swiss":
			return bracket.standings.every((run) => run.standings.length === 0);
		default:
			return bracket.sides.length === 0;
	}
}

/** Fewest matches side by side that keep a Swiss round's pools from stacking too tall. */
function swissColumnCount(group: BroadcastSwissBracket) {
	for (
		let columns = SWISS_MIN_COLUMNS;
		columns < SWISS_MAX_COLUMNS;
		columns++
	) {
		const rows = group.pools.reduce(
			(sum, pool) => sum + Math.ceil(pool.matches.length / columns),
			0,
		);
		if (rows <= SWISS_MAX_ROWS) return columns;
	}

	return SWISS_MAX_COLUMNS;
}
