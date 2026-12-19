import type { RouteProps } from "@solidjs/router";
import { createMemo, For } from "solid-js";
import { Pagination } from "~/components/Pagination";
import { useTournament } from "~/features/tournament/tournament-context";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { tournamentTeamPage } from "~/utils/urls";
import * as queries from "../api/tournament-queries";
import { TeamWithRoster } from "../components/TeamWithRoster";
import { tournamentTeamsSearchParams } from "../tournament-search-params";

export default function TournamentTeamsPage(
	props: RouteProps<"/to/:id/teams">,
) {
	const tournament = useTournament();
	const searchParams = useLocationSearchParams(tournamentTeamsSearchParams);
	const data = createMemo(() =>
		queries.tournamentTeamList(props.params.id, searchParams().page),
	);
	const pagination = useSearchParamPagination({
		definition: tournamentTeamsSearchParams,
		currentPage: () => data().currentPage,
		pagesCount: () => data().pagesCount,
	});

	return (
		<UserCardsContext value={() => data().userCards}>
			<div class="stack lg">
				<For each={data().teams} keyed={(team) => team.id}>
					{(team) => (
						<TeamWithRoster
							team={team()}
							seed={team().seedInfo?.seed}
							bracketLabel={team().seedInfo?.bracketLabel}
							teamPageUrl={tournamentTeamPage({
								tournamentId: tournament().ctx.id,
								tournamentTeamId: team().id,
							})}
						/>
					)}
				</For>
				{data().pagesCount > 1 ? (
					<Pagination
						currentPage={pagination.currentPage()}
						pagesCount={pagination.pagesCount()}
						nextPage={pagination.nextPage}
						previousPage={pagination.previousPage}
						setPage={pagination.setPage}
					/>
				) : null}
			</div>
		</UserCardsContext>
	);
}
