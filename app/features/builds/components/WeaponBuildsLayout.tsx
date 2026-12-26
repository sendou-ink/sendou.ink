import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import { createMemo } from "solid-js";
import { BackLink } from "~/components/BackLink";
import { CircleBackdrop } from "~/components/CircleBackdrop";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Image, WeaponImage } from "~/components/Image";
import { ChartColumnBig, Flame, LayoutGrid } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import type { WeaponLandingState } from "~/components/WeaponLanding";
import { weaponLandingSearchParams } from "~/components/weapon-landing-search-params";
import { buildStatsSearchParams } from "~/features/build-stats/build-stats-search-params";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { weaponIdToCategory } from "~/modules/in-game-lists/weapon-ids";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { weaponSlug } from "~/utils/english-weapon-names";
import {
	BUILDS_PAGE,
	navIconUrl,
	weaponBuildPage,
	weaponBuildPopularPage,
	weaponBuildStatsPage,
} from "~/utils/urls";
import * as queries from "../api/build-queries";
import styles from "./WeaponBuildsLayout.module.css";

/** Page layout of a weapon's build pages, same width on every tab, with tabs between its builds, ability stats and popular builds. */
export function WeaponBuildsLayout(props: {
	weaponId: MainWeaponId;
	selectedTab: "builds" | "stats" | "popular";
	children: JSX.Element;
}) {
	const { t } = useTranslation(["common", "builds", "weapons"]);
	// the stats tabs share their date filter, so switching between them keeps it
	const [statsParams] = useSearchParamsTyped(buildStatsSearchParams);
	const weapons = createMemo(() => queries.weaponsWithBuildCount());
	const buildsCount = () =>
		weapons().find((weapon) => weapon.id === props.weaponId)?.buildCount ?? 0;
	const slug = () => weaponSlug({ type: "MAIN", id: props.weaponId });

	return (
		<Main class={clsx("stack md", styles.main)}>
			<PageHeader
				image={
					<CircleBackdrop>
						<WeaponImage
							weaponSplId={props.weaponId}
							variant="build"
							size={36}
						/>
					</CircleBackdrop>
				}
				title={t(`weapons:MAIN_${props.weaponId}`)}
				subtitle={
					<>
						<Image path={navIconUrl("builds")} size={16} alt="" />
						{t("common:pages.builds")}
					</>
				}
				back={
					<BackLink
						to={weaponLandingSearchParams.href(BUILDS_PAGE, {
							category: weaponIdToCategory(props.weaponId),
						})}
						state={JSON.stringify({
							focusSearch: true,
						} satisfies WeaponLandingState)}
					/>
				}
			/>
			<SendouTabs selectedKey={props.selectedTab}>
				<SendouTabList>
					<SendouTab
						id="builds"
						href={weaponBuildPage(slug())}
						icon={<LayoutGrid />}
						number={buildsCount()}
					>
						{t("builds:linkButton.allBuilds")}
					</SendouTab>
					<SendouTab
						id="stats"
						href={buildStatsSearchParams.href(weaponBuildStatsPage(slug()), {
							date: statsParams().date,
						})}
						icon={<ChartColumnBig />}
					>
						{t("builds:linkButton.abilityStats")}
					</SendouTab>
					<SendouTab
						id="popular"
						href={buildStatsSearchParams.href(weaponBuildPopularPage(slug()), {
							date: statsParams().date,
						})}
						icon={<Flame />}
					>
						{t("builds:linkButton.popularBuilds")}
					</SendouTab>
				</SendouTabList>
				<SendouTabPanel id={props.selectedTab}>{props.children}</SendouTabPanel>
			</SendouTabs>
		</Main>
	);
}
