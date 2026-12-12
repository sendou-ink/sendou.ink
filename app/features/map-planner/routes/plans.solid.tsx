// twin-of: plans.tsx@40889e4ad9e5

import { Loading, lazy, Show } from "solid-js";
import { Placeholder } from "~/components/Placeholder";
import { useLoaderData } from "~/glue/matches";
import { useHydrated } from "~/hooks/useHydrated";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, PLANNER_URL } from "~/utils/urls";
import type { loader } from "../loaders/plans.server";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Map Planner",
		ogTitle: "Splatoon 3 Map planner",
		description:
			"Plan Splatoon 3 battles on the map with both teams' weapons, ranges and drawings",
		image: ogPageImage("plans"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["plans"],
	breadcrumb: () => ({
		imgPath: navIconUrl("plans"),
		href: PLANNER_URL,
		type: "IMAGE",
	}),
};

const MapPlanner = lazy(
	() => import("~/features/map-planner/components/MapPlanner"),
	{ export: "MapPlanner" },
);

export default function MapPlannerPage() {
	const data = useLoaderData<typeof loader>();
	const isHydrated = useHydrated();

	return (
		<Show when={isHydrated()} fallback={<Placeholder />}>
			<Loading fallback={<Placeholder />}>
				<MapPlanner noteTeams={data.noteTeams} />
			</Loading>
		</Show>
	);
}
