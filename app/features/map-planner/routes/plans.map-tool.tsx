import type { SendouRouteHandle } from "~/utils/remix.server";
import { MapTool } from "../components/MapTool";

export const handle: SendouRouteHandle = {
	i18n: ["game-misc"],
};

export default function MapToolPage() {
	return <MapTool />;
}
