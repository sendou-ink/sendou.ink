import { For } from "solid-js";
import type { TrophyTournament } from "../api/trophy-queries";
import { TournamentSummaryRow } from "./TournamentSummaryRow";
import styles from "./TrophyTournamentHistory.module.css";

export function TrophyTournamentHistory(props: {
	tournaments: TrophyTournament[];
}) {
	return (
		<ul class={styles.list}>
			<For
				each={props.tournaments}
				keyed={(tournament) => tournament.tournamentId}
			>
				{(tournament) => (
					<li>
						<TournamentSummaryRow tournament={tournament()} />
					</li>
				)}
			</For>
		</ul>
	);
}
