import type { MetaFunction } from "react-router";
import {
	Outlet,
	type ShouldRevalidateFunction,
	useOutletContext,
} from "react-router";
import type { RevalidateScope } from "~/features/chat/chat-types";
import {
	isRevalidationWithinScope,
	isSubmissionWithinScope,
} from "~/features/chat/revalidation-scope";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { tournamentPage } from "~/utils/urls";
import { isRevalidation, metaTags } from "../../../utils/remix";
import { loader, type TournamentLoaderData } from "../loaders/to.$id.server";

export { loader };

/** Route id of this route, for its child layout reading the data. */
export const TOURNAMENT_ROUTE_ID = "features/tournament/routes/to.$id";

/** Everything but the brackets' state, which a set ending or reopening (`BRACKET_PROGRESS`) leaves as it was, see the child layout `to.$id.layout`. */
export const shouldRevalidate =
	tournamentLayoutShouldRevalidate("BRACKET_PROGRESS");

/** `shouldRevalidate` of the tournament's layouts, skipping navigations within the tournament and broadcasts and submissions whose changes lie within `scope`. */
export function tournamentLayoutShouldRevalidate(
	scope: RevalidateScope,
): ShouldRevalidateFunction {
	return (args) => {
		if (isRevalidationWithinScope(args, scope)) return false;
		if (isSubmissionWithinScope(args, scope)) return false;
		if (isRevalidation(args)) return args.defaultShouldRevalidate;
		if (args.formMethod === "POST") return args.defaultShouldRevalidate;
		if (args.currentParams.id !== args.nextParams.id) {
			return args.defaultShouldRevalidate;
		}

		return false;
	};
}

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

export default function TournamentDataLayout() {
	return <Outlet />;
}

export type TournamentContext = {
	tournament: Tournament;
	bracketExpanded: boolean;
	setBracketExpanded: (expanded: boolean) => void;
	friendCode?: string;
	friendCodes?: TournamentLoaderData["friendCodes"];
	preparedMaps: TournamentLoaderData["preparedMaps"];
	vods: NonNullable<TournamentLoaderData["vods"]>;
};

export function useBracketExpanded() {
	const { bracketExpanded, setBracketExpanded } =
		useOutletContext<TournamentContext>();

	return { bracketExpanded, setBracketExpanded };
}

export function useTournamentFriendCodes() {
	return useOutletContext<TournamentContext>().friendCodes;
}

export function useTournamentPreparedMaps() {
	return useOutletContext<TournamentContext>().preparedMaps;
}

export function useTournamentVods() {
	return useOutletContext<TournamentContext>().vods;
}
