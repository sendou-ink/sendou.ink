import type { RouteProps } from "@solidjs/router";
import { createMemo } from "solid-js";
import * as queries from "../api/tournament-queries";

/** `/to/:id` itself shows nothing: its query redirects to the page the tournament's state leads to. */
export default function TournamentIndexPage(props: RouteProps<"/to/:id">) {
	const landing = createMemo(() => queries.tournamentLanding(props.params.id));

	return <>{landing()}</>;
}
