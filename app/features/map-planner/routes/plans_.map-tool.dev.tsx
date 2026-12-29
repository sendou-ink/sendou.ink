import { defineFileRoute } from "@solidjs/router/fs";
import * as plansQueries from "../api/plans-queries";
import { MapTool } from "../components/MapTool";

export const route = defineFileRoute("/plans/map-tool", {
	preload: () => void plansQueries.mapToolFiles(),
});

export default function MapToolPage() {
	return <MapTool />;
}
