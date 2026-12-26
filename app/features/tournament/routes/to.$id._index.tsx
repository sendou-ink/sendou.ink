import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import * as queries from "../api/tournament-queries";
import { tournamentLandingMiddleware } from "../tournament-landing-middleware.server";

export const middleware = [tournamentLandingMiddleware];

export const route = defineFileRoute("/to/:id", {
	preload: ({ params }) => void queries.tournamentLanding(params.id),
});

/** `/to/:id` itself shows nothing: its query redirects to the page the tournament's state leads to. */
export default function TournamentIndexPage(props: RouteProps<"/to/:id">) {
	const landing = createMemo(() => queries.tournamentLanding(props.params.id));

	return <>{landing()}</>;
}
