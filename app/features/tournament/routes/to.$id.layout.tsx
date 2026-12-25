import type { RouteProps } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal } from "solid-js";
import { containerClassName, Main } from "~/components/Main";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { tournamentHelpdeskInboxChannel } from "~/features/helpdesk/helpdesk-constants";
import {
	TournamentLayoutContext,
	TournamentProvider,
} from "~/features/tournament/tournament-context";
import { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { useMetaTags } from "~/hooks/useMetaTags";
import { tournamentPage } from "~/utils/urls";
import * as queries from "../api/tournament-queries";
import { TournamentNav } from "../components/TournamentNav";

export default function TournamentLayout(
	props: RouteProps<"/to/:id"> & { children?: JSX.Element },
) {
	// read as one, the tournament is built from both
	const layout = createLiveData(
		(id: string) =>
			Promise.all([
				queries.tournamentLayout(id),
				queries.tournamentBracketsState(id),
			]),
		() => [props.params.id],
	);
	const data = createMemo(() => layout()[0]);
	const bracketsMeta = createMemo(() => layout()[1]);
	const ctx = createMemo(() => data().tournament.ctx);
	const tournament = createMemo(
		() => new Tournament({ ctx: ctx(), bracketsMeta: bracketsMeta() }),
	);
	const [bracketExpanded, setBracketExpanded] = createSignal(true);

	useMetaTags(() => ({
		title: ctx().name,
		image: {
			url: ctx().logoUrl,
			dimensions: { width: 124, height: 124 },
		},
		url: tournamentPage(ctx().id),
	}));

	useLiveQueries(queries.TOURNAMENT_LAYOUT_KEYS);
	// keeps the organizers' helpdesk tab count fresh on every page of the tournament
	useEventsTopic(
		() => tournamentHelpdeskInboxChannel(ctx().id),
		() => typeof data().helpdeskWaitingCount === "number" && !ctx().isFinalized,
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
					streamsCount={data().streamsCount}
					helpdeskWaitingCount={data().helpdeskWaitingCount}
				/>
				<TournamentProvider tournament={tournament()}>
					<TournamentLayoutContext
						value={{
							bracketExpanded,
							setBracketExpanded,
							preparedMaps: () => data().preparedMaps,
							vods: () => data().vods ?? [],
						}}
					>
						{/* a page the server left out, the tournament missing, can't hydrate */}
						{tournament() ? props.children : null}
					</TournamentLayoutContext>
				</TournamentProvider>
			</div>
		</Main>
	);
}
