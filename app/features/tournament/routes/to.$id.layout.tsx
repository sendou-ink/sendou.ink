import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal } from "solid-js";
import { containerClassName, Main } from "~/components/Main";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { tournamentHelpdeskInboxChannel } from "~/features/helpdesk/helpdesk-constants";
import {
	TournamentLayoutContext,
	TournamentProvider,
} from "~/features/tournament/tournament-context";
import { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { useLoaderData, useRouteLoaderData } from "~/glue/matches";
import type { SerializeFrom } from "~/utils/remix";
import { TournamentNav } from "../components/TournamentNav";
import type { loader } from "../loaders/to.$id.layout.server";
import type { loader as tournamentLoader } from "../loaders/to.$id.server";
import { TOURNAMENT_ROUTE_ID } from "./to.$id";

export default function TournamentLayout(props: { children?: JSX.Element }) {
	const data = useRouteLoaderData<typeof tournamentLoader>(
		TOURNAMENT_ROUTE_ID,
	) as SerializeFrom<typeof tournamentLoader>;
	const layoutData = useLoaderData<typeof loader>();
	// the loader data is plain and replaced on revalidation, rebuilding the tournament
	const ctx = createMemo(() => data.tournament.ctx);
	const bracketsMeta = createMemo(() => layoutData.bracketsMeta);
	const tournament = createMemo(
		() => new Tournament({ ctx: ctx(), bracketsMeta: bracketsMeta() }),
	);
	const [bracketExpanded, setBracketExpanded] = createSignal(true);

	// keeps the organizers' helpdesk tab count fresh on every page of the tournament
	useTopicRevalidation(
		() => tournamentHelpdeskInboxChannel(ctx().id),
		() => typeof data.helpdeskWaitingCount === "number" && !ctx().isFinalized,
	);

	// for debugging in the browser console
	createEffect(
		() => tournament(),
		(current) => {
			if (process.env.NODE_ENV !== "development") return;
			// @ts-expect-error for dev purposes
			window.tourney = current;
		},
	);

	// always in the breakout container so the nav keeps its width across routes, avoiding a layout shift
	return (
		<Main breakoutContainer>
			<div class={containerClassName("wide")}>
				<TournamentNav
					tournament={tournament()}
					streamsCount={data.streamsCount}
					helpdeskWaitingCount={data.helpdeskWaitingCount}
				/>
				<TournamentProvider tournament={tournament()}>
					<TournamentLayoutContext
						value={{
							bracketExpanded,
							setBracketExpanded,
							friendCodes: () => data.friendCodes,
							preparedMaps: () => data.preparedMaps,
							vods: () => data.vods ?? [],
						}}
					>
						{props.children}
					</TournamentLayoutContext>
				</TournamentProvider>
			</div>
		</Main>
	);
}
