// twin-of: builds.$slug.popular.tsx@bfaa49447b89

import { For, Show } from "solid-js";
import { Ability } from "~/components/Ability";
import { EmptyState } from "~/components/EmptyState";
import { SendouSection } from "~/components/elements/Section";
import { Layers, Shapes } from "~/components/icons/lucide";
import { WeaponBuildsLayout } from "~/features/builds/components/WeaponBuildsLayout";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	BUILDS_PAGE,
	navIconUrl,
	outlinedMainWeaponImageUrl,
	weaponBuildPage,
} from "~/utils/urls";
import {
	metaTags,
	ogPageImage,
	type SerializeFrom,
} from "../../../utils/remix";
import { ANY_TIME } from "../build-stats-constants";
import { BuildStatsDateFilter } from "../components/BuildStatsDateFilter";
import { PopularBuildCard } from "../components/PopularBuildCard";
import type { loader } from "../loaders/builds.$slug.popular.server";
import styles from "./builds.$slug.popular.module.css";

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];

	return metaTags({
		title: `${args.loaderData.weaponName} popular builds`,
		ogTitle: `${args.loaderData.weaponName} Splatoon 3 popular builds`,
		description: `List of most popular ability combinations for ${args.loaderData.weaponName}.`,
		image: ogPageImage("builds"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "builds"],
	breadcrumb: ({ match }) => {
		const data = match.loaderData as SerializeFrom<typeof loader> | undefined;

		if (!data) return [];

		return [
			{
				imgPath: navIconUrl("builds"),
				href: BUILDS_PAGE,
				type: "IMAGE",
			},
			{
				imgPath: outlinedMainWeaponImageUrl(data.weaponId),
				href: weaponBuildPage(data.slug),
				type: "IMAGE",
			},
		];
	},
};

type PopularData = SerializeFrom<typeof loader>["popular"];

export default function PopularBuildsPage() {
	const { t } = useTranslation(["builds"]);
	const data = useLoaderData<typeof loader>();

	return (
		<WeaponBuildsLayout
			weaponId={data.weaponId}
			weaponName={data.weaponName}
			slug={data.slug}
			buildsCount={data.buildsCount}
			selectedTab="popular"
		>
			<div class="stack md-plus">
				<BuildStatsDateFilter loaderDate={data.date} />
				<Show
					when={data.popular.builds.length !== 0}
					fallback={
						<EmptyState navItem="builds">
							{data.date === ANY_TIME
								? t("builds:noBuildsForWeapon")
								: t("builds:noBuildsMatchingFilters")}
						</EmptyState>
					}
				>
					<div class={styles.columns}>
						<PopularBuilds popular={data.popular} />
						<aside class="stack md-plus">
							<Staples popular={data.popular} />
							<BuildVariety popular={data.popular} />
						</aside>
					</div>
				</Show>
			</div>
		</WeaponBuildsLayout>
	);
}

function PopularBuilds(props: { popular: PopularData }) {
	const { t } = useTranslation(["builds"]);
	const data = useLoaderData<typeof loader>();

	return (
		<div class="stack md">
			<ol class={styles.builds}>
				{/* ranked, kept by position */}
				<For each={props.popular.builds} keyed={false}>
					{(build) => (
						<PopularBuildCard
							build={build()}
							mostPopularPlayersCount={props.popular.builds[0].playersCount}
							weaponId={data.weaponId}
							slug={data.slug}
						/>
					)}
				</For>
			</ol>
			<p class="text-xs text-lighter text-center">
				{t("builds:popular.explanation", { weapon: data.weaponName })}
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
