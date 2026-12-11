// twin-of: to.$id.matches.$mid.tsx@ca8bda13879f
import { Show } from "solid-js";
import { containerClassName } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import { tournamentStationsChannel } from "~/features/tournament-stations/tournament-stations-utils";
import { useLoaderData } from "~/glue/matches";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { TournamentMatchBanner } from "../components/TournamentMatchBanner";
import { TournamentMatchHeader } from "../components/TournamentMatchHeader";
import { TournamentMatchTabs } from "../components/TournamentMatchTabs";
import type { loader } from "../loaders/to.$id.matches.$mid.server";
import { MatchPageProvider } from "../match-page-context";
import { tournamentMatchChannel } from "../tournament-match-utils";

export const handle: SendouRouteHandle = {
	i18n: ["q", "user", "schedule"],
};

export default function TournamentMatchPage() {
	const data = useLoaderData<typeof loader>();
	const tournament = useTournament();

	useTopicRevalidation(
		() => tournamentMatchChannel(data.match.id),
		() => !tournament().ctx.isFinalized,
	);
	useTopicRevalidation(
		() => tournamentStationsChannel(tournament().ctx.id),
		() =>
			tournament().isLan && !tournament().ctx.isFinalized && !data.matchIsOver,
	);

	return (
		<MatchPageProvider data={data}>
			<MatchPage class={containerClassName("normal")}>
				<TournamentMatchHeader data={data} />
				<Show when={data.match.id} keyed>
					{(_matchId) => <TournamentMatchBanner data={data} />}
				</Show>
				<TournamentMatchTabs data={data} />
			</MatchPage>
		</MatchPageProvider>
	);
}
