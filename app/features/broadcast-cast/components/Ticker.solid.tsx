// twin-of: Ticker.tsx@d73ba61a66b3
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { combineStyles } from "~/features/broadcast/broadcast-utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	BroadcastOtherMatch,
	BroadcastOtherMatchTeam,
} from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import layout from "./Ticker.layout.module.css";
import look from "./Ticker.module.css";

const styles = combineStyles(look, layout);

const part = scenePart("ticker");

/**
 * "Elsewhere": the tournament's other matches scrolling by with their seeds and set scores, the finished ones tagged
 * final. Nothing without other matches. The `bar` variant has no surface or label of its own, for inside another bar.
 */
export function Ticker(props: {
	matches: BroadcastOtherMatch[];
	variant?: "bar";
	class?: string;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<Show when={props.matches.length > 0}>
			<div
				class={[styles.ticker, props.class]}
				data-variant={props.variant}
				style={
					{
						"--ticker-matches": String(props.matches.length),
					} as JSX.CSSProperties
				}
				{...part("ticker")}
			>
				{props.variant === "bar" ? null : (
					<div class={styles.label} {...part("ticker-label")}>
						{t("broadcast:overlay.elsewhere")}
					</div>
				)}
				<div class={styles.viewport}>
					<div class={styles.track}>
						{/* twice in a row, scrolling by one copy loops seamlessly */}
						{[false, true].map((isCopy) => (
							<div
								class={styles.matches}
								aria-hidden={isCopy ? "true" : undefined}
							>
								<For each={props.matches} keyed={(match) => match.id}>
									{(match) => <TickerMatch match={match()} />}
								</For>
							</div>
						))}
					</div>
				</div>
			</div>
		</Show>
	);
}

function TickerMatch(props: { match: BroadcastOtherMatch }) {
	const { t } = useTranslation(["broadcast"]);
	const isWinner = (index: 0 | 1) =>
		props.match.winner === index ? ("true" as const) : undefined;
	const isLoser = (index: 0 | 1) =>
		props.match.winner !== null && props.match.winner !== index
			? ("true" as const)
			: undefined;

	return (
		<div
			class={styles.match}
			data-status={props.match.winner === null ? "live" : "over"}
			{...part("ticker-match")}
		>
			{props.match.roundName ? (
				<span class={styles.round} {...part("ticker-round")}>
					{props.match.roundName}
				</span>
			) : null}
			<TickerTeam
				team={props.match.teams[0]}
				data-winner={isWinner(0)}
				data-loser={isLoser(0)}
			/>
			<span class={styles.scores}>
				{([0, 1] as const).map((index) => (
					<span
						class={styles.score}
						data-winner={isWinner(index)}
						data-loser={isLoser(index)}
						{...part("ticker-team-score")}
					>
						{props.match.scores[index]}
					</span>
				))}
			</span>
			<TickerTeam
				team={props.match.teams[1]}
				data-winner={isWinner(1)}
				data-loser={isLoser(1)}
			/>
			{props.match.winner === null ? null : (
				<span class={styles.final} {...part("ticker-final")}>
					{t("broadcast:overlay.final")}
				</span>
			)}
		</div>
	);
}

function TickerTeam(props: {
	team: BroadcastOtherMatchTeam | null;
	"data-winner"?: "true";
	"data-loser"?: "true";
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<span
			class={styles.team}
			data-winner={props["data-winner"]}
			data-loser={props["data-loser"]}
			{...part("ticker-team")}
		>
			{typeof props.team?.seed === "number" ? (
				<span class={styles.seed} {...part("ticker-team-seed")}>
					{props.team.seed}
				</span>
			) : null}
			<span class={styles.name} {...part("ticker-team-name")}>
				{props.team?.name ?? t("broadcast:overlay.tbd")}
			</span>
		</span>
	);
}
