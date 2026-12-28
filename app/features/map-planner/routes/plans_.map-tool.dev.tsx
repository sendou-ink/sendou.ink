import { defineFileRoute } from "@solidjs/router/fs";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as plansQueries from "../api/plans-queries";
import { MapTool } from "../components/MapTool";

export const route = defineFileRoute("/plans/map-tool", {
	preload: () => void plansQueries.mapToolFiles(),
});

export const handle: SendouRouteHandle = {
	i18n: ["game-misc"],
};

export default function MapToolPage() {
	return <MapTool />;
}
