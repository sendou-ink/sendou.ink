// twin-of: TournamentStream.tsx@cdbe661bec1c
import { Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import {
	StreamCard,
	StreamCardUser,
} from "~/features/live-streams/components/StreamCard";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import type { TournamentStream as TournamentStreamType } from "~/features/tournament-bracket/core/Tournament";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { tournamentTeamPage } from "~/utils/urls";

export function TournamentStream(props: {
	streamer: LiveStream.StreamerStreams<TournamentStreamType>;
	withThumbnail?: boolean;
	/** Whether Splattercolor Screen can be played in the match the stream shows, for a viewer who avoids it. */
	screenLegal?: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const mostViewed = () => props.streamer.streams[0];

	const team = () => {
		const teamId = mostViewed().teamId;
		return teamId !== null ? tournament().teamById(teamId) : null;
	};

	const castName = () =>
		tournament().ctx.castAccounts?.find((castAccount) =>
			LiveStream.isSameAccount(castAccount, mostViewed()),
		)?.name ?? mostViewed().account;

	return (
		<StreamCard
			streamer={props.streamer}
			withThumbnail={props.withThumbnail ?? true}
			screenLegal={props.screenLegal}
			testId="tournament-stream"
			title={
				<Show
					when={mostViewed().user}
					fallback={
						<span class="stack horizontal sm items-center">
							<Avatar size="xxs" url={tournament().ctx.logoUrl} />
							{t("tournament:streams.cast")}
							<span class="text-lighter truncate">{castName()}</span>
						</span>
					}
				>
					{(user) => <StreamCardUser user={user()} />}
				</Show>
			}
			aside={
				<Show when={team()}>
					{(shownTeam) => (
						<a
							href={tournamentTeamPage({
								tournamentId: tournament().ctx.id,
								tournamentTeamId: shownTeam().id,
							})}
							class="stack horizontal xs items-center text-theme-secondary"
							title={shownTeam().name}
						>
							<Avatar
								size="xxs"
								url={shownTeam().logoUrl}
								identiconInput={shownTeam().name}
							/>
							<span class="truncate">{shownTeam().name}</span>
						</a>
					)}
				</Show>
			}
		/>
	);
}
