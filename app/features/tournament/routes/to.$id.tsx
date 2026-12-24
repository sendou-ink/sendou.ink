import type { JSX } from "@solidjs/web";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { Tournament } from "../../tournament-bracket/core/Tournament";
import * as queries from "../api/tournament-queries";
import { tournamentLandingPage } from "../tournament-urls";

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

/** The tournament's route, the child layout `to.$id.layout` reading its data and rendering it. */
export default function TournamentRoute(props: { children?: JSX.Element }) {
	return <>{props.children}</>;
}
