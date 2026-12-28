import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Show } from "solid-js";
import { Ability } from "~/components/Ability";
import { EmptyState } from "~/components/EmptyState";
import { SendouSection } from "~/components/elements/Section";
import { Layers, Shapes } from "~/components/icons/lucide";
import * as buildQueries from "~/features/builds/api/build-queries";
import { WeaponBuildsLayout } from "~/features/builds/components/WeaponBuildsLayout";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { weaponNameSlugToId, weaponSlug } from "~/utils/english-weapon-names";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import {
	BUILDS_PAGE,
	navIconUrl,
	outlinedMainWeaponImageUrl,
	weaponBuildPage,
} from "~/utils/urls";
import * as queries from "../api/build-stats-queries";
import { ANY_TIME } from "../build-stats-constants";
import { buildStatsSearchParams } from "../build-stats-search-params";
import { BuildStatsDateFilter } from "../components/BuildStatsDateFilter";
import { PopularBuildCard } from "../components/PopularBuildCard";
import styles from "./builds_.$slug_.popular.module.css";

export const route = defineFileRoute("/builds/:slug/popular", {
	preload: ({ params, location }) => {
		void buildQueries.weaponsWithBuildCount();
		void queries.weaponPopularBuilds(
			params.slug,
			buildStatsSearchParams.parse(new URLSearchParams(location.search)).date,
		);
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "builds"],
	breadcrumb: ({ match }) => {
		const weaponId = weaponNameSlugToId(match.params.slug);

		return [
			{
				imgPath: navIconUrl("builds"),
				href: BUILDS_PAGE,
				type: "IMAGE",
			},
			...(weaponId === null
				? []
				: [
						{
							imgPath: outlinedMainWeaponImageUrl(weaponId),
							href: weaponBuildPage(match.params.slug!),
							type: "IMAGE" as const,
						},
					]),
		];
	},
};

type PopularData = Awaited<
	ReturnType<typeof queries.weaponPopularBuilds>
>["popular"];

export default function PopularBuildsPage(
	props: RouteProps<"/builds/:slug/popular">,
) {
	const { t } = useTranslation(["builds", "weapons"]);
	const params = useLocationSearchParams(buildStatsSearchParams);
	const data = createMemo(() =>
		queries.weaponPopularBuilds(props.params.slug, params().date),
	);
	const weaponName = () => t(`weapons:MAIN_${data().weaponId}`);

	useMetaTags(() => ({
		title: `${weaponName()} popular builds`,
		ogTitle: `${weaponName()} Splatoon 3 popular builds`,
		description: `List of most popular ability combinations for ${weaponName()}.`,
		image: ogPageImage("builds"),
	}));

	return (
		<WeaponBuildsLayout weaponId={data().weaponId} selectedTab="popular">
			<div class="stack md-plus">
				<BuildStatsDateFilter resolvedDate={data().date} />
				<Show
					when={data().popular.builds.length !== 0}
					fallback={
						<EmptyState navItem="builds">
							{data().popular.playersCount > 0
								? t("builds:popular.noSharedBuilds")
								: data().date === ANY_TIME
									? t("builds:noBuildsForWeapon")
									: t("builds:noBuildsMatchingFilters")}
						</EmptyState>
					}
				>
					<div class={styles.columns}>
						<PopularBuilds
							popular={data().popular}
							weaponId={data().weaponId}
							weaponName={weaponName()}
						/>
						<aside class="stack md-plus">
							<Staples popular={data().popular} />
							<BuildVariety popular={data().popular} />
						</aside>
					</div>
				</Show>
			</div>
		</WeaponBuildsLayout>
	);
}

function PopularBuilds(props: {
	popular: PopularData;
	weaponId: MainWeaponId;
	weaponName: string;
}) {
	const { t } = useTranslation(["builds"]);
	const slug = () => weaponSlug({ type: "MAIN", id: props.weaponId });

	return (
		<div class="stack md">
			<ol class={styles.builds}>
				{/* ranked, kept by position */}
				<For each={props.popular.builds} keyed={false}>
					{(build) => (
						<PopularBuildCard
							build={build()}
							mostPopularPlayersCount={props.popular.builds[0].playersCount}
							weaponId={props.weaponId}
							slug={slug()}
						/>
					)}
				</For>
			</ol>
			<p class="text-xs text-lighter text-center">
				{t("builds:popular.explanation", { weapon: props.weaponName })}
			</p>
		</div>
	);
}

function Staples(props: { popular: PopularData }) {
	const { t } = useTranslation(["builds", "game-misc"]);

	return (
		<SendouSection title={t("builds:popular.staples.title")} icon={Layers}>
			<p class="text-xs text-lighter">
				{t("builds:popular.staples.explanation", {
					count: props.popular.builds.length,
				})}
			</p>
			<ul class={styles.staples}>
				<For each={props.popular.staples} keyed={(staple) => staple.ability}>
					{(staple) => (
						<li class={styles.staple}>
							<Ability ability={staple().ability} size="SUBTINY" />
							<div class="stack xxs">
								<div class="stack horizontal sm justify-between text-xs">
									<span class="truncate">
										{t(`game-misc:ABILITY_${staple().ability}`)}
									</span>
									<span class="font-semi-bold">
										{staple().buildsCount}/{props.popular.builds.length}
									</span>
								</div>
								<progress
									class={styles.bar}
									value={staple().buildsCount}
									max={props.popular.builds.length}
									aria-label={t(`game-misc:ABILITY_${staple().ability}`)}
								/>
							</div>
						</li>
					)}
				</For>
			</ul>
		</SendouSection>
	);
}

function BuildVariety(props: { popular: PopularData }) {
	const { t } = useTranslation(["builds"]);

	return (
		<SendouSection title={t("builds:popular.variety.title")} icon={Shapes}>
			<dl class={styles.varietyNumbers}>
				<div>
					<dt class="text-xs text-lighter">
						{t("builds:popular.variety.players")}
					</dt>
					<dd class={styles.varietyNumber}>{props.popular.playersCount}</dd>
				</div>
				<div>
					<dt class="text-xs text-lighter">
						{t("builds:popular.variety.uniqueBuilds")}
					</dt>
					<dd class={styles.varietyNumber}>
						{props.popular.uniqueBuildsCount}
					</dd>
				</div>
			</dl>
			<div class="stack xs">
				<progress
					class={styles.bar}
					value={props.popular.topBuildsPercentage}
					max={100}
					aria-label={`${props.popular.topBuildsPercentage}%`}
				/>
				<p class="text-xs">
					{t("builds:popular.variety.topBuildsShare", {
						percentage: props.popular.topBuildsPercentage,
						count: props.popular.topBuildsCount,
					})}
				</p>
			</div>
		</SendouSection>
	);
}
