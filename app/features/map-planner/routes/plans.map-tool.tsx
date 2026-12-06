import type { SendouRouteHandle } from "~/utils/remix.server";
import { action } from "../actions/plans.map-tool.server";
import { MapTool } from "../components/MapTool";
import { loader } from "../loaders/plans.map-tool.server";

export { action, loader };

export const handle: SendouRouteHandle = {
	i18n: ["game-misc"],
};

export default function MapToolPage() {
	return <MapTool />;
}
