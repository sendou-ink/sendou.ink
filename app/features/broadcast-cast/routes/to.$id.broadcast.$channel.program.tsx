import type { RouteProps } from "@solidjs/router";
import { createMemo } from "solid-js";
import { BroadcastProgram } from "~/features/broadcast/components/BroadcastProgram";
import { useMetaTags } from "~/hooks/useMetaTags";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as queries from "../api/broadcast-cast-queries";
import { CAST_SCENE_SET } from "../components/CastScene";

export const handle: SendouRouteHandle = {
	i18n: ["broadcast"],
	bare: true,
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
