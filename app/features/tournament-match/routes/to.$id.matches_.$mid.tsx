import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { containerClassName } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import { tournamentStationsChannel } from "~/features/tournament-stations/tournament-stations-utils";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { useUserCardFriendCodes } from "~/features/user-card/user-card-hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as queries from "../api/tournament-match-queries";
import { TournamentMatchBanner } from "../components/TournamentMatchBanner";
import { TournamentMatchHeader } from "../components/TournamentMatchHeader";
import { TournamentMatchTabs } from "../components/TournamentMatchTabs";
import { MatchPageProvider } from "../match-page-context";
import { tournamentMatchChannel } from "../tournament-match-utils";

export const route = defineFileRoute("/to/:id/matches/:mid", {
	preload: ({ params }) => {
		void queries.tournamentMatchDetails(params.id, params.mid);
		void queries.tournamentMatchReportedWeapons(params.id, params.mid);
	},
	info: {
		chatRooms: (params) =>
			queries.tournamentMatchChatRooms(params.id, params.mid),
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["q", "user", "schedule"],
};

export default function TournamentMatchPage(
	props: RouteProps<"/to/:id/matches/:mid">,
) {
	const tournament = useTournament();
	const matchData = createLiveData(queries.tournamentMatchDetails, () => [
		props.params.id,
		props.params.mid,
	]);
	const reportedWeapons = createLiveData(
		queries.tournamentMatchReportedWeapons,
		() => [props.params.id, props.params.mid],
	);
	const data = createMemo(() => ({
		...matchData(),
		reportedWeapons: reportedWeapons(),
	}));

	useUserCardFriendCodes(() => data().userCards);

	// the chat rooms too: the set's opens once both of its teams are known
	useLiveQueries([
		queries.tournamentMatchDetails.key,
		queries.tournamentMatchReportedWeapons.key,
		queries.tournamentScannedTimelines.key,
		queries.tournamentMatchChatRooms.key,
	]);
	useEventsTopic(
		() => tournamentMatchChannel(data().match.id),
		() => !tournament().ctx.isFinalized,
	);
	useEventsTopic(
		() => tournamentStationsChannel(tournament().ctx.id),
		() =>
			tournament().isLan &&
			!tournament().ctx.isFinalized &&
			!data().matchIsOver,
	);

	return (
		<UserCardsContext value={() => data().userCards}>
			<MatchPageProvider data={data()}>
				<MatchPage class={containerClassName("normal")}>
					<TournamentMatchHeader data={data()} />
					<Show when={data().match.id} keyed>
						{(_matchId) => <TournamentMatchBanner data={data()} />}
					</Show>
					<TournamentMatchTabs data={data()} />
				</MatchPage>
			</MatchPageProvider>
		</UserCardsContext>
	);
}
