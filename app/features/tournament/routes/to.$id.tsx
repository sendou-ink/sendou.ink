import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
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
import type { SendouRouteHandle } from "~/utils/remix.server";
import { tournamentPage } from "~/utils/urls";
import * as queries from "../api/tournament-queries";
import { TournamentNav } from "../components/TournamentNav";
import { tournamentLandingPage } from "../tournament-urls";

export const route = defineFileRoute("/to/:id", {
	preload: ({ params }) => {
		for (const read of [
			queries.tournamentLayout,
			queries.tournamentBracketsState,
		]) {
			void read(params.id);
		}
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["tournament", "calendar"],
	breadcrumb: async ({ match }) => {
		// the page shows the query's error (a missing or hidden tournament), the breadcrumb just leaves it out
		const id = match.params.id as string;
		const [layout, bracketsMeta] = await Promise.all([
			queries.tournamentLayout(id).catch(() => null),
			queries.tournamentBracketsState(id).catch(() => null),
		]);
		if (!layout || !bracketsMeta) return;

		const { ctx, status } = new Tournament({
			ctx: layout.tournament.ctx,
			bracketsMeta,
		});

		return {
			imgPath: ctx.logoUrl,
			href: tournamentLandingPage({ tournamentId: ctx.id, status }),
			type: "IMAGE" as const,
			text: ctx.name,
		};
	},
};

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
