// twin-of: builds.tsx@a1555c1a9843

import { Main } from "~/components/Main";
import { WeaponLanding } from "~/components/WeaponLanding";
import { weaponLandingSearchParams } from "~/components/weapon-landing-search-params";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { weaponSlug } from "~/utils/english-weapon-names";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { BUILDS_PAGE, navIconUrl, weaponBuildPage } from "~/utils/urls";
import type { loader } from "../loaders/builds.server";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Builds",
		ogTitle: "Splatoon 3 builds for all weapons",
		description:
			"View Splatoon 3 builds for all weapons by the best players. Includes collection of user submitted builds and an aggregation of ability stats.",
		image: ogPageImage("builds"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "builds"],
	breadcrumb: () => ({
		imgPath: navIconUrl("builds"),
		href: BUILDS_PAGE,
		type: "IMAGE",
	}),
};

export default function BuildsPage() {
	const { t } = useTranslation(["common", "weapons", "builds"]);
	const data = useLoaderData<typeof loader>();

	return (
		<Main bigger>
			<WeaponLanding
				title={t("common:pages.builds")}
				backTo="/"
				weapons={data.weapons}
				weaponPoolIds={data.weaponPoolIds}
				weaponHref={(weaponId) =>
					weaponBuildPage(weaponSlug({ type: "MAIN", id: weaponId }))
				}
				categoryHref={(category) =>
					weaponLandingSearchParams.href(BUILDS_PAGE, { category })
				}
				weaponSuffix={(weapon) =>
					t("builds:weaponBuildCount", { count: weapon.buildCount })
				}
				navItem="builds"
			/>
		</Main>
	);
}
