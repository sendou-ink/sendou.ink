// twin-of: broadcast.program.tsx@0a0ee52b7bbb

import { BroadcastProgram } from "~/features/broadcast/components/BroadcastProgram";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { CAST_SCENE_SET } from "../components/CastScene";
import type { loader } from "../loaders/broadcast.program.server";

export const handle: SendouRouteHandle = {
	i18n: ["broadcast"],
	bare: true,
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Broadcast overlay",
		location: args.location,
	});
};

/** A user's OBS URL, showing the broadcast it is pointed at. */
export default function BroadcastProgramPage() {
	const data = useLoaderData<typeof loader>();

	return (
		<BroadcastProgram
			sceneSet={CAST_SCENE_SET}
			broadcast={data.broadcast}
			initialState={data.state}
			programKey={data.programKey}
			initialObsAudio={data.obsAudio}
		/>
	);
}

/** On air the error page would cover the footage, nothing is shown instead. */
export function ErrorBoundary() {
	return null;
}
