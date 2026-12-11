// twin-of: HoldScene.tsx@f2663708ca52
import { Show, useContext } from "solid-js";
import { BroadcastClipsContext } from "~/features/broadcast/broadcast-clips-context";
import { useServerNow } from "~/features/broadcast/broadcast-hooks";
import type { BroadcastView } from "~/features/broadcast/broadcast-types";
import {
	combineStyles,
	formatClock,
} from "~/features/broadcast/broadcast-utils";
import * as Producer from "~/features/broadcast/core/Producer";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { CAST_PRODUCER_RULES } from "../broadcast-cast-constants";
import type { CastBroadcastState, CastScene } from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import layout from "./HoldScene.layout.module.css";
import look from "./HoldScene.module.css";
import { Matchup } from "./Matchup";
import { NowPlaying } from "./NowPlaying";
import { SceneBackdrop } from "./SceneBackdrop";
import { Ticker } from "./Ticker";

const styles = combineStyles(look, layout);

const part = scenePart("hold");

/** Full screen of the scenes without gameplay (starting soon, break, technical difficulties, ending): a big title, the headline, what music is playing and, on break, the next match and the other matches' ticker. Starting soon given a duration counts it down. Also the scenes' fallback when they have nothing to show. */
export function HoldScene(props: {
	scene: CastScene;
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const { t } = useTranslation(["broadcast"]);
	const nextMatch = () =>
		props.state.match && !props.state.match.progress[props.view].isOver
			? props.state.match
			: null;
	const headline = () =>
		props.state.settings.headline ||
		(props.scene === "technical" ? t("broadcast:overlay.standBy") : null);

	return (
		<div class={styles.hold}>
			<SceneBackdrop
				variant={props.scene === "technical" ? "alert" : undefined}
			/>
			<div class={styles.content} {...part("content")}>
				<img
					class={styles.tournamentLogo}
					src={props.state.tournament.logoUrl}
					alt=""
					{...part("tournament-logo")}
				/>
				<div class={styles.eyebrow} {...part("tournament-name")}>
					{props.state.tournament.name}
				</div>
				<h1 class={styles.title} {...part("title")}>
					{t(`broadcast:overlay.title.${props.scene}`)}
				</h1>
				{props.scene === "starting" ? (
					<Countdown state={props.state} view={props.view} />
				) : null}
				{headline() ? (
					<p class={styles.headline} {...part("headline")}>
						{headline()}
					</p>
				) : null}
				<NowPlaying state={props.state} class={styles.nowPlaying} />
			</div>
			<Show when={props.scene === "break" ? nextMatch() : null}>
				{(match) => (
					<div class={styles.matchup}>
						<div class={styles.matchupLabel} {...part("matchup-label")}>
							{t("broadcast:overlay.upNext")}
						</div>
						<Matchup
							match={match()}
							view={props.view}
							state={props.state}
							showsScore={false}
						/>
					</div>
				)}
			</Show>
			{props.scene === "break" ? (
				<Ticker matches={props.state.otherMatches} class={styles.ticker} />
			) : null}
		</div>
	);
}

/** Time left of the scene on air, the whole duration on next. */
function Countdown(props: { state: CastBroadcastState; view: BroadcastView }) {
	const clips = useContext(BroadcastClipsContext);
	const now = useServerNow(() => clips.clockOffsetMs);
	const lengthMs = () =>
		Producer.lengthMs(CAST_PRODUCER_RULES, props.state[props.view]);
	const remainingMs = () => {
		const endsAt =
			props.view === "live"
				? Producer.liveEndsAt(CAST_PRODUCER_RULES, props.state)
				: null;
		const currentNow = now();

		return endsAt === null
			? lengthMs()
			: currentNow === null
				? null
				: endsAt - currentNow;
	};

	return (
		<Show when={lengthMs() !== null}>
			<div class={styles.countdown} {...part("countdown")}>
				{remainingMs() === null ? null : formatClock(remainingMs()!)}
			</div>
		</Show>
	);
}
