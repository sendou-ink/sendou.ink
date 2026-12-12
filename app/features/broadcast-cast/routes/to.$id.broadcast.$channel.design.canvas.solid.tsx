// twin-of: to.$id.broadcast.$channel.design.canvas.tsx@3e3665fb6101

import { BroadcastDesignCanvas } from "~/features/broadcast/components/BroadcastDesignCanvas";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { CAST_SCENE_SET } from "../components/CastScene";

export const handle: SendouRouteHandle = {
	i18n: ["broadcast"],
	bare: true,
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Broadcast designer",
		location: args.location,
	});
};

/** The designer's preview: the cast overlay rendering the mock state the designer embedding it posts. */
export default function BroadcastDesignCanvasPage() {
	return <BroadcastDesignCanvas sceneSet={CAST_SCENE_SET} />;
}

export function ErrorBoundary() {
	return null;
}
