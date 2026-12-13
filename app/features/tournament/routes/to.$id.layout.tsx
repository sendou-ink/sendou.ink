import * as React from "react";
import { Outlet, useLoaderData, useRouteLoaderData } from "react-router";
import { containerClassName, Main } from "~/components/Main";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { tournamentHelpdeskInboxChannel } from "~/features/helpdesk/helpdesk-constants";
import { TournamentProvider } from "~/features/tournament/tournament-context";
import { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { invariant } from "~/utils/invariant";
import { TournamentNav } from "../components/TournamentNav";
import { loader } from "../loaders/to.$id.layout.server";
import type { TournamentLoaderData } from "../loaders/to.$id.server";
import {
	TOURNAMENT_ROUTE_ID,
	type TournamentContext,
	tournamentLayoutShouldRevalidate,
} from "./to.$id";

export { loader };

/** Only match results (`MATCH_RESULTS`) leave the brackets' state as it was. */
export const shouldRevalidate =
	tournamentLayoutShouldRevalidate("MATCH_RESULTS");

export default function TournamentLayout() {
	const data = useRouteLoaderData<TournamentLoaderData>(TOURNAMENT_ROUTE_ID);
	invariant(data, "Tournament layout rendered outside of to.$id");
	const { bracketsMeta } = useLoaderData<typeof loader>();
	const tournament = new Tournament({
		ctx: data.tournament.ctx,
		bracketsMeta,
	});
	const [bracketExpanded, setBracketExpanded] = React.useState(true);

	// keeps the organizers' helpdesk tab count fresh on every page of the tournament
	useTopicRevalidation(
		tournamentHelpdeskInboxChannel(tournament.ctx.id),
		typeof data.helpdeskWaitingCount === "number" &&
			!tournament.ctx.isFinalized,
	);

	// for debugging in the browser console
	React.useEffect(() => {
		if (process.env.NODE_ENV !== "development") return;
		// @ts-expect-error for dev purposes
		window.tourney = tournament;
	}, [tournament]);

	const content = (
		<>
			<TournamentNav
				tournament={tournament}
				streamsCount={data.streamsCount}
				helpdeskWaitingCount={data.helpdeskWaitingCount}
			/>
			<TournamentProvider tournament={tournament}>
				<Outlet
					context={
						{
							tournament,
							bracketExpanded,
							setBracketExpanded,
							friendCodes: data.friendCodes,
							preparedMaps: data.preparedMaps,
							vods: data.vods ?? [],
						} satisfies TournamentContext
					}
				/>
			</TournamentProvider>
		</>
	);

	// always in the breakout container so the nav keeps its width across routes, avoiding a layout shift
	return (
		<Main breakoutContainer>
			<div className={containerClassName("wide")}>{content}</div>
		</Main>
	);
}
