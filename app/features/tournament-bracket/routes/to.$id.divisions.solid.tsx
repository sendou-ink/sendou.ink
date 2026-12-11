// twin-of: to.$id.divisions.tsx@b19f6482f837
import { For } from "solid-js";
import { Users } from "~/components/icons/lucide";
import { Redirect } from "~/components/Redirect";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { BracketMeta } from "../core/Tournament";
import styles from "./to.$id.divisions.module.css";

export default function TournamentDivisionsPage() {
	const tournament = useTournament();
	const user = useUser();

	const ownDivisionIdx = () => {
		const ownTeam = tournament().teamMemberOfByUser(user());
		return ownTeam ? (ownTeam.startingBracketIdx ?? 0) : null;
	};

	// a single division has nothing to choose between, its brackets page is the one
	return (
		<>
			{tournament().leagueDivisions.length <= 1 ? (
				<Redirect
					to={tournamentBracketsPage({ tournamentId: tournament().ctx.id })}
				/>
			) : (
				<div class={styles.grid}>
					<For
						each={tournament().leagueDivisions}
						keyed={(division) => division.idx}
					>
						{(division) => (
							<DivisionLink
								division={division()}
								isParticipant={ownDivisionIdx() === division().idx}
							/>
						)}
					</For>
				</div>
			)}
		</>
	);
}

function DivisionLink(props: {
	division: BracketMeta;
	isParticipant: boolean;
}) {
	const { t } = useTranslation(["calendar"]);
	const tournament = useTournament();

	return (
		<a
			href={tournamentBracketsPage({
				tournamentId: tournament().ctx.id,
				divisionIdx: props.division.idx,
			})}
			class={[styles.link, { [styles.participant]: props.isParticipant }]}
			data-testid="division-link"
		>
			{props.division.name}
			<div class={styles.participantCounts}>
				<Users />{" "}
				{t("calendar:count.teams", {
					count: tournament().teamsCountOfBracket(props.division.idx),
				})}
			</div>
		</a>
	);
}
