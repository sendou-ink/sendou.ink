// twin-of: to.$id.broadcast.$channel.program.tsx@a939e1f964ef

import { BroadcastProgram } from "~/features/broadcast/components/BroadcastProgram";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { CAST_SCENE_SET } from "../components/CastScene";
import type { loader } from "../loaders/to.$id.broadcast.$channel.program.server";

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

export default function BroadcastOverlayPage() {
	const data = useLoaderData<typeof loader>();

	return (
		<BroadcastProgram
			sceneSet={CAST_SCENE_SET}
			broadcast={{ tournamentId: data.tournamentId, slug: data.slug }}
			initialState={data.state}
		/>
	);
}

/** On air the error page would cover the footage, nothing is shown instead. */
export function ErrorBoundary() {
	return null;
}
