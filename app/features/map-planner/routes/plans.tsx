import { createMemo, Loading, lazy, Show } from "solid-js";
import { useHydrated } from "~/hooks/useHydrated";
import { useMetaTags } from "~/hooks/useMetaTags";
import { ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, PLANNER_URL } from "~/utils/urls";
import * as queries from "../api/plans-queries";
import { PlannerFrame } from "../components/PlannerFrame";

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
	const noteTeams = createMemo(() => queries.mapNoteTeams());
	const isHydrated = useHydrated();

	useMetaTags(() => ({
		title: "Map Planner",
		ogTitle: "Splatoon 3 Map planner",
		description:
			"Plan Splatoon 3 battles on the map with both teams' weapons, ranges and drawings",
		image: ogPageImage("plans"),
	}));

	return (
		<Show when={isHydrated()} fallback={<PlannerFrame />}>
			<Loading fallback={<PlannerFrame />}>
				<MapPlanner noteTeams={noteTeams()} />
			</Loading>
		</Show>
	);
}
