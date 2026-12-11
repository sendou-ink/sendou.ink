// twin-of: TournamentMatchHeader.tsx@32ea0e9fa7bf
import { BackLink } from "~/components/BackLink";
import { MatchPageHeader } from "~/components/match-page/MatchPageHeader";
import { useTournament } from "~/features/tournament/tournament-context";
import type { BracketsPageState } from "~/features/tournament-bracket/routes/to.$id.brackets";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import type { TournamentMatchLoaderData } from "../loaders/to.$id.matches.$mid.server";

export function TournamentMatchHeader(props: {
	data: TournamentMatchLoaderData;
}) {
	const tournament = useTournament();

	return (
		<MatchPageHeader
			subtitle={props.data.bracketContext.names.bracketName}
			topRight={
				<BackLink
					to={tournamentBracketsPage({
						tournamentId: tournament().ctx.id,
						bracketIdx: props.data.bracketContext.bracketIdx,
						groupId: props.data.bracketContext.bracketsPageGroupId ?? undefined,
					})}
					state={JSON.stringify({
						scrollToMatchId: props.data.match.id,
					} satisfies BracketsPageState)}
					noscroll=""
					data-testid="back-to-bracket-button"
				/>
			}
		>
			{props.data.bracketContext.names.roundName}
		</MatchPageHeader>
	);
}
