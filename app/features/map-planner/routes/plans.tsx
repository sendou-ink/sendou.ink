import { lazy } from "react";
import { type MetaFunction, useLoaderData } from "react-router";
import { useHydrated } from "~/hooks/useHydrated";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, PLANNER_URL } from "~/utils/urls";
import { PlannerFrame } from "../components/PlannerFrame";
import { loader } from "../loaders/plans.server";

export { loader };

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

const MapPlanner = lazy(() =>
	import("~/features/map-planner/components/MapPlanner").then((module) => ({
		default: module.MapPlanner,
	})),
);

export default function MapPlannerPage() {
	const data = useLoaderData<typeof loader>();
	const isHydrated = useHydrated();

	if (!isHydrated) return <PlannerFrame />;

	return <MapPlanner noteTeams={data.noteTeams} />;
}
