import { BroadcastDesignCanvas } from "~/features/broadcast/components/BroadcastDesignCanvas";
import { useMetaTags } from "~/hooks/useMetaTags";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { CAST_SCENE_SET } from "../components/CastScene";

export const handle: SendouRouteHandle = {
	i18n: ["broadcast"],
};

export default function BroadcastDesignCanvasPage() {
	useMetaTags(() => ({ title: "Broadcast designer" }));

	return <BroadcastDesignCanvas sceneSet={CAST_SCENE_SET} />;
}

export function ErrorBoundary() {
	return null;
}
