import { lazy } from "react";
import { Placeholder } from "~/components/Placeholder";
import { useHydrated } from "~/hooks/useHydrated";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { loader } from "../loaders/plans.map-gallery.server";

export { loader };

export const handle: SendouRouteHandle = {
	i18n: ["game-misc"],
};

const MapGallery = lazy(() =>
	import("~/features/map-planner/components/MapGallery").then((module) => ({
		default: module.MapGallery,
	})),
);

export default function MapGalleryPage() {
	const isHydrated = useHydrated();

	if (!isHydrated) return <Placeholder />;

	return <MapGallery />;
}
