import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { BroadcastProgram } from "~/features/broadcast/components/BroadcastProgram";
import { useMetaTags } from "~/hooks/useMetaTags";
import { fixedLanguageMiddleware } from "~/modules/i18n/i18next.server";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as queries from "../api/broadcast-cast-queries";
import { CAST_SCENE_SET } from "../components/CastScene";

export const middleware = [fixedLanguageMiddleware("en")];

export const route = defineFileRoute("/to/:id/broadcast/:channel/program", {
	preload: ({ params }) =>
		void queries.broadcastChannelProgram(params.id, params.channel),
	info: { bare: true },
});

export const handle: SendouRouteHandle = {
	i18n: ["broadcast"],
};

export default function BroadcastOverlayPage(
	props: RouteProps<"/to/:id/broadcast/:channel/program">,
) {
	const data = createMemo(() =>
		queries.broadcastChannelProgram(props.params.id, props.params.channel),
	);

	useMetaTags(() => ({ title: "Broadcast overlay" }));

	return (
		<BroadcastProgram
			sceneSet={CAST_SCENE_SET}
			broadcast={{ tournamentId: data().tournamentId, slug: data().slug }}
			initialState={data().state}
		/>
	);
}

/** On air the error page would cover the footage, nothing is shown instead. */
export function ErrorBoundary() {
	return null;
}
