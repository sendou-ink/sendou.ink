// twin-of: to.$id.streams.tsx@549e8a2013ff
import { For, Show } from "solid-js";
import { Redirect } from "~/components/Redirect";
import { StreamsPage } from "~/features/live-streams/components/StreamsPage";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { tournamentRegisterPage } from "~/utils/urls";
import { TournamentStream } from "../components/TournamentStream";
import type { TournamentStreamsLoaderData } from "../loaders/to.$id.streams.server";

export default function TournamentStreamsPage() {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const data = useLoaderData<TournamentStreamsLoaderData>();

	return (
		<Show
			when={tournament().hasStarted && !tournament().everyBracketOver}
			fallback={<Redirect to={tournamentRegisterPage(tournament().ctx.id)} />}
		>
			<StreamsPage navItem="medal" emptyText={t("tournament:streams.none")}>
				<For
					each={LiveStream.groupByStreamer(data.streams)}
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
		</Show>
	);
}
