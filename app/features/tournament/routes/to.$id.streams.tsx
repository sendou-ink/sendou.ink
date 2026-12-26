import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Show } from "solid-js";
import { Redirect } from "~/components/Redirect";
import { StreamsPage } from "~/features/live-streams/components/StreamsPage";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { tournamentRegisterPage } from "~/utils/urls";
import * as queries from "../api/tournament-queries";
import { TournamentStream } from "../components/TournamentStream";

export const route = defineFileRoute("/to/:id/streams", {
	preload: ({ params }) => void queries.tournamentStreams(params.id),
});

export default function TournamentStreamsPage(
	props: RouteProps<"/to/:id/streams">,
) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const data = createMemo(() => queries.tournamentStreams(props.params.id));

	return (
		<Show
			when={tournament().hasStarted && !tournament().everyBracketOver}
			fallback={<Redirect to={tournamentRegisterPage(tournament().ctx.id)} />}
		>
			<UserCardsContext value={() => data().userCards}>
				<StreamsPage navItem="medal" emptyText={t("tournament:streams.none")}>
					<For
						each={LiveStream.groupByStreamer(data().streams)}
						keyed={(streamer) => LiveStream.key(streamer.streams[0])}
					>
						{(streamer) => (
							<TournamentStream
								streamer={streamer()}
								screenLegal={streamer().streams[0].screenLegal}
							/>
						)}
					</For>
				</StreamsPage>
			</UserCardsContext>
		</Show>
	);
}
