import type { JSX } from "@solidjs/web";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { tournamentPage } from "~/utils/urls";
import * as queries from "../api/tournament-queries";

export const handle: SendouRouteHandle = {
	i18n: ["tournament", "calendar"],
	breadcrumb: async ({ match }) => {
		// the page shows the query's error (a missing or hidden tournament), the breadcrumb just leaves it out
		const data = await queries
			.tournamentLayout(match.params.id as string)
			.catch(() => null);
		if (!data) return;

		return {
			imgPath: data.tournament.ctx.logoUrl,
			href: tournamentPage(data.tournament.ctx.id),
			type: "IMAGE" as const,
			text: data.tournament.ctx.name,
		};
	},
};

/** The tournament's route, the child layout `to.$id.layout` reading its data and rendering it. */
export default function TournamentRoute(props: { children?: JSX.Element }) {
	return <>{props.children}</>;
}
