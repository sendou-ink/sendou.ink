// twin-of: scanner.tsx@a17fa9a2d481

import { Loading, lazy, Show } from "solid-js";
import { Main } from "~/components/Main";
import { Placeholder } from "~/components/Placeholder";
import { useHydrated } from "~/hooks/useHydrated";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, SCANNER_PAGE } from "~/utils/urls";
import { scannerSearchParams } from "../scanner-search-params";

// `builds` powers the empty/UNKNOWN ability label in <Ability />; the weapon
// and game-misc namespaces the scanner cards rely on are always loaded.
export const handle: SendouRouteHandle = {
	i18n: ["builds"],
	breadcrumb: () => ({
		imgPath: navIconUrl("scanner"),
		href: SCANNER_PAGE,
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Scanner",
		description:
			"Keep it running while you play: reads your Splatoon 3 games off a capture card or a VoD, uploads the results to sendou.ink and clips your best moments",
		location: args.location,
	});
};

// Everything below the shell assumes a browser (analyzer worker, IndexedDB,
// WebCodecs, getUserMedia): nothing from core/worker/capture/store may be
// imported at route-module top level — only inside this lazy client tree.
const ScannerApp = lazy(
	() => import("~/features/scanner/components/ScannerApp"),
	{ export: "ScannerApp" },
);

export default function ScannerPage() {
	const isHydrated = useHydrated();
	const [view] = useSearchParam(scannerSearchParams, "view");

	return (
		<Main bigger breakoutContainer={view() === "coach"}>
			<Show when={isHydrated()} fallback={<Placeholder />}>
				<Loading fallback={<Placeholder />}>
					<ScannerApp />
				</Loading>
			</Show>
		</Main>
	);
}
