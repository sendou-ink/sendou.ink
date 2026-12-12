// twin-of: scrims.$id.tsx@5d49dc264b65

import { Main } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, scrimsPage } from "../../../utils/urls";
import { ScrimMatchBanner } from "../components/ScrimMatchBanner";
import { ScrimMatchHeader } from "../components/ScrimMatchHeader";
import { ScrimMatchTabs } from "../components/ScrimMatchTabs";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Scrim",
		image: ogPageImage("scrims"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["scrims", "q", "user"],
	breadcrumb: () => ({
		imgPath: navIconUrl("scrims"),
		href: scrimsPage(),
		type: "IMAGE",
	}),
};

export default function ScrimPage() {
	return (
		<Main>
			<MatchPage>
				<ScrimMatchHeader />
				<ScrimMatchBanner />
				<ScrimMatchTabs />
			</MatchPage>
		</Main>
	);
}
