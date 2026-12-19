import { createMemo } from "solid-js";
import { broadcastProgramSearchParams } from "~/features/broadcast/broadcast-search-params";
import { BroadcastProgram } from "~/features/broadcast/components/BroadcastProgram";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as queries from "../api/broadcast-cast-queries";
import { CAST_SCENE_SET } from "../components/CastScene";

export const handle: SendouRouteHandle = {
	i18n: ["broadcast"],
	bare: true,
};

/** A user's OBS URL, showing the broadcast it is pointed at. */
export default function BroadcastProgramPage() {
	const searchParams = useLocationSearchParams(broadcastProgramSearchParams);
	const data = createMemo(() => queries.broadcastProgram(searchParams().key));

	useMetaTags(() => ({ title: "Broadcast overlay" }));

	return (
		<BroadcastProgram
			sceneSet={CAST_SCENE_SET}
			broadcast={data().broadcast}
			initialState={data().state}
			programKey={data().programKey}
			initialObsAudio={data().obsAudio}
		/>
	);
}

/** On air the error page would cover the footage, nothing is shown instead. */
export function ErrorBoundary() {
	return null;
}
