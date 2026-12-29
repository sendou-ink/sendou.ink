import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import * as R from "remeda";
import { createMemo, For, Show } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { Pagination } from "~/components/Pagination";
import { useTournament } from "~/features/tournament/tournament-context";
import { useUserCardFriendCodes } from "~/features/user-card/user-card-hooks";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { tournamentTeamPage } from "~/utils/urls";
import * as queries from "../api/tournament-queries";
import { TeamWithRoster } from "../components/TeamWithRoster";
import { tournamentTeamsSearchParams } from "../tournament-search-params";

export const route = defineFileRoute("/to/:id/teams", {
	preload: ({ params, location }) => {
		void queries.tournamentTeamList(
			params.id,
			tournamentTeamsSearchParams.parse(new URLSearchParams(location.search))
				.page,
		);
	},
});

export default function TournamentTeamsPage(
	props: RouteProps<"/to/:id/teams">,
) {
	const { t } = useTranslation(["tournament"]);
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

	useUserCardFriendCodes(() =>
		R.mapToObj(
			data().teams.flatMap((team) => team.members),
			(member) => [member.userId, member.friendCode],
		),
	);

	return (
		<Show
			when={data().teams.length > 0}
			fallback={<EmptyState>{t("tournament:teams.empty")}</EmptyState>}
		>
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
		</Show>
	);
}
