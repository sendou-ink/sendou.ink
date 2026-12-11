// twin-of: to.$id.teams.tsx@6ffc523882fa
import { For } from "solid-js";
import { Pagination } from "~/components/Pagination";
import { useTournament } from "~/features/tournament/tournament-context";
import { useLoaderData } from "~/glue/matches";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { tournamentTeamPage } from "~/utils/urls";
import { TeamWithRoster } from "../components/TeamWithRoster";
import type { TournamentTeamsLoaderData } from "../loaders/to.$id.teams.server";
import { tournamentTeamsSearchParams } from "../tournament-search-params";

export default function TournamentTeamsPage() {
	const tournament = useTournament();
	const data = useLoaderData<TournamentTeamsLoaderData>();
	const pagination = useSearchParamPagination({
		definition: tournamentTeamsSearchParams,
		currentPage: () => data.currentPage,
		pagesCount: () => data.pagesCount,
	});

	return (
		<div class="stack lg">
			<For each={data.teams} keyed={(team) => team.id}>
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
			{data.pagesCount > 1 ? (
				<Pagination
					currentPage={pagination.currentPage()}
					pagesCount={pagination.pagesCount()}
					nextPage={pagination.nextPage}
					previousPage={pagination.previousPage}
					setPage={pagination.setPage}
				/>
			) : null}
		</div>
	);
}
