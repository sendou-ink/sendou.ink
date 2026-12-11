// twin-of: Matchup.tsx@2b67a741e55b
import { For } from "solid-js";
import type {
	BroadcastMatch,
	BroadcastView,
} from "~/features/broadcast/broadcast-types";
import {
	combineStyles,
	matchSides,
	roundLabel,
} from "~/features/broadcast/broadcast-utils";
import { Logo } from "~/features/broadcast/components/Logo";
import { SetLength } from "~/features/broadcast/components/SetLength";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CastBroadcastState } from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import layout from "./Matchup.layout.module.css";
import look from "./Matchup.module.css";

const styles = combineStyles(look, layout);

const part = scenePart("matchup");

/** The featured match in a line: both teams with their seeds and the set score once it started (unless `showsScore` is off), round and set length under. */
export function Matchup(props: {
	match: BroadcastMatch;
	view: BroadcastView;
	state: Pick<CastBroadcastState, "swapSides">;
	showsScore?: boolean;
}) {
	const { t } = useTranslation(["broadcast"]);
	const sides = () => matchSides(props.match, props.view, props.state);
	const hasStarted = () =>
		(props.showsScore ?? true) &&
		props.match.progress[props.view].resultCount > 0;

	return (
		<div class={styles.matchup} {...part("matchup")}>
			<div class={styles.teams}>
				<For each={sides()} keyed={(side) => side.side}>
					{(side) => (
						<div
							class={styles.team}
							data-team={side().side}
							data-loser={side().isLoser ? "true" : undefined}
							{...part("team")}
						>
							<Logo
								of={side().team}
								class={styles.logo}
								{...part("team-logo")}
							/>
							<div class={styles.title}>
								<span class={styles.name} {...part("team-name")}>
									{side().team?.name ?? t("broadcast:overlay.tbd")}
								</span>
								{side().team?.seed ? (
									<span class={styles.seed} {...part("team-seed")}>
										{t("broadcast:overlay.seed", { seed: side().team!.seed })}
									</span>
								) : null}
							</div>
							{hasStarted() ? (
								<span class={styles.score} {...part("team-score")}>
									{side().score}
								</span>
							) : null}
						</div>
					)}
				</For>
				<span class={styles.versus} {...part("versus")}>
					{t("broadcast:overlay.vs")}
				</span>
			</div>
			<div class={styles.round} {...part("round")}>
				{roundLabel(props.match)}
				{roundLabel(props.match) ? " · " : null}
				<SetLength match={props.match} />
			</div>
		</div>
	);
}
