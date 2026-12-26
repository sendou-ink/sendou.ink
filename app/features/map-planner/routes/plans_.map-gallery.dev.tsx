import { Loading, lazy, Show } from "solid-js";
import { Placeholder } from "~/components/Placeholder";
import { useHydrated } from "~/hooks/useHydrated";
import type { SendouRouteHandle } from "~/utils/route-handle";

export const handle: SendouRouteHandle = {
	i18n: ["game-misc"],
};

const MapGallery = lazy(
	() => import("~/features/map-planner/components/MapGallery"),
	{ export: "MapGallery" },
);

export default function MapGalleryPage() {
	const isHydrated = useHydrated();

	return (
		<Show when={isHydrated()} fallback={<Placeholder />}>
			<Loading fallback={<Placeholder />}>
				<MapGallery />
			</Loading>
		</Show>
	);
}
