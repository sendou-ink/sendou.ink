// twin-of: TrophyTournamentHistory.tsx@71924cfca6ef
import { For } from "solid-js";
import type { TrophyTournamentsLoaderData } from "../routes/trophies.$id.tournaments";
import { TournamentSummaryRow } from "./TournamentSummaryRow";
import styles from "./TrophyTournamentHistory.module.css";

export function TrophyTournamentHistory(props: {
	tournaments: TrophyTournamentsLoaderData["tournaments"];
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
