// twin-of: builds.$slug.stats.tsx@2e88201661a0
import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import * as R from "remeda";
import { createSignal, createUniqueId, For, Show } from "solid-js";
import { Ability } from "~/components/Ability";
import { EmptyState } from "~/components/EmptyState";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSection } from "~/components/elements/Section";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { WeaponImage } from "~/components/Image";
import {
	ChartColumnBig,
	ChartNoAxesColumn,
	Crosshair,
} from "~/components/icons/lucide";
import { WeaponBuildsLayout } from "~/features/builds/components/WeaponBuildsLayout";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { Ability as AbilityType } from "~/modules/in-game-lists/types";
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
import { ANY_TIME, AP_DISTRIBUTION_BINS } from "../build-stats-constants";
import { BuildStatsDateFilter } from "../components/BuildStatsDateFilter";
import {
	ComparisonBar,
	ComparisonBarLegend,
} from "../components/ComparisonBar";
import type { loader } from "../loaders/builds.$slug.stats.server";
import styles from "./builds.$slug.stats.module.css";

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];

	return metaTags({
		title: `${args.loaderData.weaponName} popular abilities`,
		ogTitle: `${args.loaderData.weaponName} Splatoon 3 popular abilities`,
		description: `List of the most popular abilities for ${args.loaderData.weaponName} in Splatoon 3.`,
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

type Stats = SerializeFrom<typeof loader>["stats"];
type StackableAbilityStats = Stats["stackableAbilities"][number];

const MAIN_ONLY_GEAR_TYPES = ["HEAD", "CLOTHES", "SHOES"] as const;

export default function BuildStatsPage() {
	const { t } = useTranslation(["builds"]);
	const data = useLoaderData<typeof loader>();

	return (
		<WeaponBuildsLayout
			weaponId={data.weaponId}
			weaponName={data.weaponName}
			slug={data.slug}
			buildsCount={data.buildsCount}
			selectedTab="stats"
		>
			<div class="stack md-plus">
				<BuildStatsDateFilter loaderDate={data.date} />
				<Show
					when={data.stats.weaponBuildsCount !== 0}
					fallback={
						<EmptyState navItem="builds">
							{data.date === ANY_TIME
								? t("builds:noBuildsForWeapon")
								: t("builds:noBuildsMatchingFilters")}
						</EmptyState>
					}
				>
					<KeyStats stats={data.stats} />
					<div class={styles.columns}>
						<div class="stack md-plus">
							<AbilityPointAverages
								stats={data.stats}
								weaponName={data.weaponName}
							/>
							<MainOnlyAbilities stats={data.stats} />
						</div>
						<AbilityBreakdown
							stackableAbilities={data.stats.stackableAbilities}
							weaponName={data.weaponName}
							weaponCategory={data.weaponCategory}
						/>
					</div>
				</Show>
			</div>
		</WeaponBuildsLayout>
	);
}

function KeyStats(props: { stats: Stats }) {
	const { t } = useTranslation(["builds"]);

	const mostRun = () =>
		props.stats.stackableAbilities.reduce((run, ability) =>
			ability.percentage > run.percentage ? ability : run,
		);
	const mostInvested = () =>
		props.stats.stackableAbilities.reduce((invested, ability) =>
			apDifference(ability) > apDifference(invested) ? ability : invested,
		);
	const mostSkipped = () =>
		props.stats.stackableAbilities.reduce((skipped, ability) =>
			apDifference(ability) < apDifference(skipped) ? ability : skipped,
		);
	const mainOnlyKeyStat = () => {
		const mostFavoredMainOnly = R.firstBy(
			props.stats.mainOnlyAbilities.filter(
				(ability) => percentageDifference(ability) > 0,
			),
			[percentageDifference, "desc"],
		);
		const mostRunMainOnly = props.stats.mainOnlyAbilities.find(
			(ability) => ability.percentage.weapon > 0,
		);

		return mostFavoredMainOnly
			? {
					label: t("builds:stats.mostFavoredMainOnly"),
					ability: mostFavoredMainOnly,
				}
			: mostRunMainOnly
				? { label: t("builds:stats.mostRunMainOnly"), ability: mostRunMainOnly }
				: null;
	};

	return (
		<div class={styles.keyStats}>
			<KeyStat
				label={t("builds:stats.mostRun")}
				ability={mostRun().name}
				sub={t("builds:stats.inPercentageOfBuilds", {
					percentage: mostRun().percentage,
				})}
			/>
			<KeyStat
				label={t("builds:stats.mostInvested")}
				ability={mostInvested().name}
				sub={
					<span class="text-success">
						{t("builds:stats.apVsAllWeapons", {
							difference: formatDifference(apDifference(mostInvested())),
						})}
					</span>
				}
			/>
			<KeyStat
				label={t("builds:stats.mostSkipped")}
				ability={mostSkipped().name}
				sub={
					<span class="text-warning">
						{t("builds:stats.apVsAllWeapons", {
							difference: formatDifference(apDifference(mostSkipped())),
						})}
					</span>
				}
			/>
			<Show when={mainOnlyKeyStat()}>
				{(keyStat) => (
					<KeyStat
						label={keyStat().label}
						ability={keyStat().ability.name}
						sub={t("builds:stats.inPercentageOfBuildsVsAll", {
							percentage: keyStat().ability.percentage.weapon,
							difference: formatDifference(
								percentageDifference(keyStat().ability),
							),
						})}
					/>
				)}
			</Show>
		</div>
	);
}

function KeyStat(props: {
	label: string;
	ability: AbilityType;
	sub: JSX.Element;
}) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<SendouSection title={props.label}>
			<div class="stack horizontal sm-plus items-center">
				<Ability
					ability={props.ability}
					size="MAIN"
					class={styles.keyStatAbility}
				/>
				<div class="stack xxs">
					<div class={styles.keyStatValue}>
						{t(`game-misc:ABILITY_${props.ability}`)}
					</div>
					<div class="text-xs text-lighter">{props.sub}</div>
				</div>
			</div>
		</SendouSection>
	);
}

function AbilityPointAverages(props: { stats: Stats; weaponName: string }) {
	const { t } = useTranslation(["builds", "game-misc"]);
	const [sort, setSort] = createSignal<"AVERAGE" | "DIFFERENCE">("AVERAGE");
	const name = createUniqueId();

	const sortedAbilities = () =>
		sort() === "AVERAGE"
			? props.stats.stackableAbilities
			: [...props.stats.stackableAbilities].sort(
					(a, b) => apDifference(b) - apDifference(a),
				);
	const scaleMax = () =>
		Math.max(
			...props.stats.stackableAbilities.flatMap((ability) => [
				ability.apAverage.weapon,
				ability.apAverage.all,
			]),
		);
	const toBarPercentage = (ap: number) =>
		scaleMax() === 0 ? 0 : (ap / scaleMax()) * 100;

	return (
		<SendouSection
			title={t("builds:stats.ap.title")}
			icon={ChartColumnBig}
			action={
				<SendouChipRadioGroup>
					{(["AVERAGE", "DIFFERENCE"] as const).map((option) => (
						<SendouChipRadio
							name={name}
							value={option}
							checked={sort() === option}
							onChange={() => setSort(option)}
						>
							{t(`builds:stats.sort.${option}`)}
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
			}
		>
			<div class="stack horizontal md justify-between flex-wrap">
				<ComparisonBarLegend weaponName={props.weaponName} />
				<span class="text-xs text-lighter">
					{t("builds:stats.basedOnBuilds", {
						count: props.stats.weaponBuildsCount,
					})}
				</span>
			</div>
			<ul class={styles.abilityRows}>
				<For each={sortedAbilities()} keyed={(ability) => ability.name}>
					{(ability) => {
						const abilityName = () => t(`game-misc:ABILITY_${ability().name}`);
						const difference = () => apDifference(ability());

						return (
							<li class={styles.abilityRow}>
								<Ability ability={ability().name} size="SUB" />
								<div class="stack xs">
									<div class="stack horizontal sm justify-between items-center flex-wrap">
										<span class="text-sm font-semi-bold">{abilityName()}</span>
										<span class="text-xs text-lighter whitespace-nowrap">
											{t("builds:stats.inPercentageOfBuilds", {
												percentage: ability().percentage,
											})}
										</span>
									</div>
									<ComparisonBar
										value={toBarPercentage(ability().apAverage.weapon)}
										comparisonValue={toBarPercentage(ability().apAverage.all)}
										label={`${abilityName()}: ${props.weaponName} ${ability().apAverage.weapon} AP, all weapons ${ability().apAverage.all} AP`}
									/>
								</div>
								<div class={styles.abilityValue}>
									<span class="font-bold whitespace-nowrap">
										{t("builds:stats.ap", { ap: ability().apAverage.weapon })}
									</span>
									<span
										class={styles.difference}
										data-sign={Math.sign(difference())}
									>
										{t("builds:stats.vsAll", {
											difference: formatDifference(difference()),
										})}
									</span>
								</div>
							</li>
						);
					}}
				</For>
			</ul>
		</SendouSection>
	);
}

function MainOnlyAbilities(props: { stats: Stats }) {
	const { t } = useTranslation(["builds", "game-misc"]);

	return (
		<section class="stack sm-plus">
			<h2 class="text-md">{t("builds:stats.percentage.title")}</h2>
			<div class={styles.gearSlots}>
				{MAIN_ONLY_GEAR_TYPES.map((gearType) => {
					const abilities = () =>
						props.stats.mainOnlyAbilities.filter(
							(ability) => ability.gearType === gearType,
						);
					const slotPercentage = () =>
						R.sumBy(abilities(), (ability) => ability.percentage.weapon);

					return (
						<SendouSection title={t(`builds:stats.gear.${gearType}`)}>
							<div class="text-xs text-lighter">
								{t("builds:stats.slotUsage", {
									percentage: Math.round(slotPercentage()),
								})}
							</div>
							<ul class={styles.mainOnlyRows}>
								<For each={abilities()} keyed={(ability) => ability.name}>
									{(ability) => {
										const abilityName = () =>
											t(`game-misc:ABILITY_${ability().name}`);

										return (
											<li class={styles.mainOnlyRow}>
												<Ability ability={ability().name} size="SUBTINY" />
												<div class="stack xxs">
													<div class="stack horizontal sm justify-between flex-wrap text-xs">
														<span>{abilityName()}</span>
														<span class="whitespace-nowrap">
															<span class="font-bold">
																{ability().percentage.weapon}%
															</span>{" "}
															<span class="text-lighter">
																{t("builds:stats.allPercentage", {
																	percentage: ability().percentage.all,
																})}
															</span>
														</span>
													</div>
													<ComparisonBar
														size="small"
														value={ability().percentage.weapon}
														comparisonValue={ability().percentage.all}
														label={`${abilityName()}: ${ability().percentage.weapon}%, all weapons ${ability().percentage.all}%`}
													/>
												</div>
											</li>
										);
									}}
								</For>
							</ul>
						</SendouSection>
					);
				})}
			</div>
		</section>
	);
}

function AbilityBreakdown(props: {
	stackableAbilities: Array<StackableAbilityStats>;
	weaponName: string;
	weaponCategory: SerializeFrom<typeof loader>["weaponCategory"];
}) {
	const { t } = useTranslation(["builds", "game-misc", "common"]);
	const [selectedAbilityName, setSelectedAbilityName] = createSignal<
		StackableAbilityStats["name"] | null
	>(null);

	const selectedAbility = () =>
		props.stackableAbilities.find(
			(ability) => ability.name === selectedAbilityName(),
		) ?? props.stackableAbilities[0];

	return (
		<aside class="stack md-plus">
			<SendouSection
				title={t("builds:stats.distribution.title")}
				icon={ChartNoAxesColumn}
			>
				<SendouSelect
					label={t("builds:stats.ability")}
					items={props.stackableAbilities.map((ability) => ({
						id: ability.name,
						name: t(`game-misc:ABILITY_${ability.name}`),
					}))}
					selectedKey={selectedAbility().name}
					onSelectionChange={(key) => {
						if (key) {
							setSelectedAbilityName(key as StackableAbilityStats["name"]);
						}
					}}
				>
					{(item) => (
						<SendouSelectItem id={item.id}>
							<span class="stack horizontal sm items-center">
								<Ability ability={item.id} size="TINY" />
								{item.name}
							</span>
						</SendouSelectItem>
					)}
				</SendouSelect>
				<AbilityPointDistribution
					ability={selectedAbility()}
					weaponName={props.weaponName}
				/>
			</SendouSection>
			<SendouSection
				title={t("builds:stats.peers.title", {
					category: t(`common:weapon.category.${props.weaponCategory}`),
				})}
				icon={Crosshair}
			>
				<WeaponComparison ability={selectedAbility()} />
			</SendouSection>
		</aside>
	);
}

function AbilityPointDistribution(props: {
	ability: StackableAbilityStats;
	weaponName: string;
}) {
	const { t } = useTranslation(["builds", "game-misc"]);

	const abilityName = () => t(`game-misc:ABILITY_${props.ability.name}`);
	const maxPercentage = () =>
		Math.max(...props.ability.distribution.map((bin) => bin.percentage));
	const mostCommonBin = () =>
		props.ability.distribution.find(
			(bin) => bin.percentage === maxPercentage(),
		)!;
	const skippedPercentage = () => props.ability.distribution[0].percentage;
	const isMajority = () => mostCommonBin().percentage > 50;

	const distributionSummary = () => {
		if (mostCommonBin().min === 0) {
			return t("builds:stats.distribution.run", {
				weapon: props.weaponName,
				ability: abilityName(),
				percentage: R.round(100 - skippedPercentage(), 1),
			});
		}

		return t(
			isMajority()
				? "builds:stats.distribution.summary"
				: "builds:stats.distribution.mostCommon",
			{
				weapon: props.weaponName,
				ability: abilityName(),
				range: binLabel(mostCommonBin()),
				percentage: mostCommonBin().percentage,
			},
		);
	};

	return (
		<div class="stack sm-plus">
			<div
				role="img"
				aria-label={`${abilityName()} AP distribution: ${props.ability.distribution.map((bin) => `${binLabel(bin)} AP ${bin.percentage}%`).join(", ")}`}
				class={styles.distribution}
			>
				{/* the bins are the same for every ability, kept by position */}
				<For each={props.ability.distribution} keyed={false}>
					{(bin) => (
						<div class={styles.distributionColumn}>
							<div class={styles.distributionBarArea}>
								<div
									class={styles.distributionBar}
									data-highlighted={String(bin() === mostCommonBin())}
									style={{
										height: `${maxPercentage() === 0 ? 0 : (bin().percentage / maxPercentage()) * 100}%`,
									}}
								>
									<span class={styles.distributionValue}>
										{bin().percentage}%
									</span>
								</div>
							</div>
							<span class="text-xxs text-lighter">{binLabel(bin())}</span>
						</div>
					)}
				</For>
			</div>
			<p class="text-xs">
				{mostCommonBin().min === 0 && isMajority()
					? t("builds:stats.distribution.mostlySkipped", {
							weapon: props.weaponName,
							ability: abilityName(),
						})
					: `${distributionSummary()} ${t("builds:stats.distribution.skipped", {
							percentage: skippedPercentage(),
						})}`}
			</p>
		</div>
	);
}

function WeaponComparison(props: { ability: StackableAbilityStats }) {
	const { t } = useTranslation(["builds", "weapons", "game-misc"]);
	const data = useLoaderData<typeof loader>();

	const maxAverage = () =>
		Math.max(...props.ability.peers.map((peer) => peer.apAverage));

	return (
		<div class="stack sm-plus">
			<p class="text-xs text-lighter">
				{t("builds:stats.peers.explanation", {
					ability: t(`game-misc:ABILITY_${props.ability.name}`),
				})}
			</p>
			<ul class={styles.peers}>
				<For each={props.ability.peers} keyed={(peer) => peer.weaponSplId}>
					{(peer) => (
						<li
							class={styles.peer}
							data-viewed={String(peer().weaponSplId === data.weaponId)}
						>
							<WeaponImage
								weaponSplId={peer().weaponSplId}
								variant="badge"
								size={20}
							/>
							<span class="truncate">
								{t(`weapons:MAIN_${peer().weaponSplId}`)}
							</span>
							<div class={styles.peerBar}>
								<div
									style={{
										width: `${maxAverage() === 0 ? 0 : (peer().apAverage / maxAverage()) * 100}%`,
									}}
								/>
							</div>
							<span class="font-bold text-right">{peer().apAverage}</span>
						</li>
					)}
				</For>
			</ul>
		</div>
	);
}

function apDifference(ability: StackableAbilityStats) {
	return ability.apAverage.weapon - ability.apAverage.all;
}

function percentageDifference(ability: Stats["mainOnlyAbilities"][number]) {
	return ability.percentage.weapon - ability.percentage.all;
}

function formatDifference(difference: number) {
	const rounded = Number(difference.toFixed(1));
	if (rounded === 0) return "±0";

	return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}`;
}

function binLabel(bin: { min: number; max: number }) {
	if (bin.min === bin.max) return String(bin.min);
	if (bin.max === AP_DISTRIBUTION_BINS.at(-1)!.max) return `${bin.min}+`;

	return `${bin.min}–${bin.max}`;
}
