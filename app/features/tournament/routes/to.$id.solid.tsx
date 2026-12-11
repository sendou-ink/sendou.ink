// twin-of: to.$id.tsx@79cac92c3494
import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import { createEffect, createMemo, createSignal } from "solid-js";
import { containerClassName, Main } from "~/components/Main";
import {
	TournamentLayoutContext,
	TournamentProvider,
} from "~/features/tournament/tournament-context";
import { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { useLoaderData } from "~/glue/matches";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { tournamentPage } from "~/utils/urls";
import { metaTags } from "../../../utils/remix";
import { TournamentNav } from "../components/TournamentNav";
import type { loader, TournamentLoaderData } from "../loaders/to.$id.server";

export {
	useBracketExpanded,
	useTournamentFriendCodes,
	useTournamentPreparedMaps,
	useTournamentVods,
} from "~/features/tournament/tournament-context";

export const meta: MetaFunction = (args) => {
	const data = args.loaderData as TournamentLoaderData | undefined;

	if (!data) return [];

	return metaTags({
		title: data.tournament.ctx.name,
		image: {
			url: data.tournament.ctx.logoUrl,
			dimensions: { width: 124, height: 124 },
		},
		location: args.location,
		url: tournamentPage(data.tournament.ctx.id),
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["tournament", "calendar"],
	breadcrumb: ({ match }) => {
		const data = match.loaderData as TournamentLoaderData | undefined;

		if (!data) return [];

		return [
			{
				imgPath: data.tournament.ctx.logoUrl,
				href: tournamentPage(data.tournament.ctx.id),
				type: "IMAGE" as const,
				text: data.tournament.ctx.name,
			},
		];
	},
};

export default function TournamentLayout(props: { children?: JSX.Element }) {
	const data = useLoaderData<typeof loader>();
	// the loader data is plain and replaced on revalidation, rebuilding the tournament
	const tournament = createMemo(() => new Tournament(data.tournament));
	const [bracketExpanded, setBracketExpanded] = createSignal(true);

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
