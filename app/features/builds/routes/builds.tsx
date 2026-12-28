import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { Main } from "~/components/Main";
import { WeaponLanding } from "~/components/WeaponLanding";
import { weaponLandingSearchParams } from "~/components/weapon-landing-search-params";
import * as weaponLandingQueries from "~/features/build-analyzer/api/weapon-landing-queries";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { weaponSlug } from "~/utils/english-weapon-names";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { BUILDS_PAGE, navIconUrl, weaponBuildPage } from "~/utils/urls";
import * as queries from "../api/build-queries";

export const route = defineFileRoute("/builds", {
	preload: () => {
		void queries.weaponsWithBuildCount();
		void weaponLandingQueries.ownPoolWeaponIds();
	},
});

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
	const weapons = createMemo(() => queries.weaponsWithBuildCount());
	const weaponPoolIds = createMemo(() =>
		weaponLandingQueries.ownPoolWeaponIds(),
	);

	useMetaTags(() => ({
		title: "Builds",
		ogTitle: "Splatoon 3 builds for all weapons",
		description:
			"View Splatoon 3 builds for all weapons by the best players. Includes collection of user submitted builds and an aggregation of ability stats.",
		image: ogPageImage("builds"),
	}));

	return (
		<Main bigger>
			<WeaponLanding
				title={t("common:pages.builds")}
				backTo="/"
				weapons={weapons()}
				weaponPoolIds={weaponPoolIds()}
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
