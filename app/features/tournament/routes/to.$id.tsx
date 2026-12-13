import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "~/utils/http";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { tournamentPage } from "~/utils/urls";
import { metaTags } from "../../../utils/remix";
import type { TournamentLoaderData } from "../loaders/to.$id.server";

/** Route id of this route, for its child layout reading the data. */
export const TOURNAMENT_ROUTE_ID = "features/tournament/routes/to.$id";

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

/** Loads everything but the brackets' state, which the child layout `to.$id.layout` loads apart and renders the tournament with. */
export default function TournamentDataLayout(props: {
	children?: JSX.Element;
}) {
	return <>{props.children}</>;
}
