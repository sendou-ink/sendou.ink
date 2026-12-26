import { defineFileRoute } from "@solidjs/router/fs";
import { clientOnly } from "@solidjs/web";
import { createMemo } from "solid-js";
import { useMetaTags } from "~/hooks/useMetaTags";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { navIconUrl, PLANNER_URL } from "~/utils/urls";
import * as queries from "../api/plans-queries";
import { PlannerFrame } from "../components/PlannerFrame";

export const route = defineFileRoute("/plans", {
	preload: () => void queries.mapNoteTeams(),
});

export const handle: SendouRouteHandle = {
	i18n: ["plans"],
	breadcrumb: () => ({
		imgPath: navIconUrl("plans"),
		href: PLANNER_URL,
		type: "IMAGE",
	}),
};

const MapPlanner = clientOnly(
	() => import("~/features/map-planner/components/MapPlanner"),
	{ export: "MapPlanner" },
);

export default function MapPlannerPage() {
	const noteTeams = createMemo(() => queries.mapNoteTeams());

	useMetaTags(() => ({
		title: "Map Planner",
		ogTitle: "Splatoon 3 Map planner",
		description:
			"Plan Splatoon 3 battles on the map with both teams' weapons, ranges and drawings",
		image: ogPageImage("plans"),
	}));

	return <MapPlanner noteTeams={noteTeams()} fallback={<PlannerFrame />} />;
}
