// twin-of: WeaponBuildsLayout.tsx@9015a88d888f
import type { JSX } from "@solidjs/web";
import clsx from "clsx";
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
import {
	BUILDS_PAGE,
	navIconUrl,
	weaponBuildPage,
	weaponBuildPopularPage,
	weaponBuildStatsPage,
} from "~/utils/urls";
import styles from "./WeaponBuildsLayout.module.css";

/** Page layout of a weapon's build pages, same width on every tab, with tabs between its builds, ability stats and popular builds. */
export function WeaponBuildsLayout(props: {
	weaponId: MainWeaponId;
	weaponName: string;
	slug: string;
	buildsCount: number;
	selectedTab: "builds" | "stats" | "popular";
	children: JSX.Element;
}) {
	const { t } = useTranslation(["common", "builds"]);
	// the stats tabs share their date filter, so switching between them keeps it
	const [statsParams] = useSearchParamsTyped(buildStatsSearchParams);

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
				title={props.weaponName}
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
						href={weaponBuildPage(props.slug)}
						icon={<LayoutGrid />}
						number={props.buildsCount}
					>
						{t("builds:linkButton.allBuilds")}
					</SendouTab>
					<SendouTab
						id="stats"
						href={buildStatsSearchParams.href(
							weaponBuildStatsPage(props.slug),
							{ date: statsParams().date },
						)}
						icon={<ChartColumnBig />}
					>
						{t("builds:linkButton.abilityStats")}
					</SendouTab>
					<SendouTab
						id="popular"
						href={buildStatsSearchParams.href(
							weaponBuildPopularPage(props.slug),
							{ date: statsParams().date },
						)}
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
