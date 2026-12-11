// twin-of: plans.map-tool.tsx@636a93db061e
import type { SendouRouteHandle } from "~/utils/remix.server";
import { MapTool } from "../components/MapTool";

export const handle: SendouRouteHandle = {
	i18n: ["game-misc"],
};

export default function MapToolPage() {
	return <MapTool />;
}
