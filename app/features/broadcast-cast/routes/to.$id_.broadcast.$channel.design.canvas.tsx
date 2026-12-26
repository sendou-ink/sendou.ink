import { defineFileRoute } from "@solidjs/router/fs";
import { BroadcastDesignCanvas } from "~/features/broadcast/components/BroadcastDesignCanvas";
import { useMetaTags } from "~/hooks/useMetaTags";
import { fixedLanguageMiddleware } from "~/modules/i18n/i18next.server";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { CAST_SCENE_SET } from "../components/CastScene";

export const middleware = [fixedLanguageMiddleware("en")];

export const route = defineFileRoute(
	"/to/:id/broadcast/:channel/design/canvas",
	{
		info: { bare: true },
	},
);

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
