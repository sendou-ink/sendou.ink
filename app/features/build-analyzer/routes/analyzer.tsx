import clsx from "clsx";
import {
	ChartSpline,
	HardDriveDownload,
	SlidersHorizontal,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import type { MetaFunction, ShouldRevalidateFunction } from "react-router";
import { Link, useLoaderData } from "react-router";
import * as R from "remeda";
import { AbilitiesSelector } from "~/components/AbilitiesSelector";
import { Ability } from "~/components/Ability";
import { BackLink } from "~/components/BackLink";
import { CircleBackdrop } from "~/components/CircleBackdrop";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import {
	Image,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { LineChart, type LineChartSeries } from "~/components/LineChart";
import { weaponToSelectedWeapon } from "~/components/layout/WeaponSearch";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { Placeholder } from "~/components/Placeholder";
import { Table } from "~/components/Table";
import {
	WeaponLanding,
	type WeaponLandingState,
} from "~/components/WeaponLanding";
import { useUser } from "~/features/auth/core/user";
import { CURRENT_PATCH } from "~/features/builds/builds-constants";
import { BuildImageExportDialog } from "~/features/img-export/components/BuildImageExportDialog";
import { objectDamageCalculatorPage } from "~/features/object-damage-calculator/calculator-urls";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { userNewBuildPage } from "~/features/user-page/user-page-urls";
import { useHydrated } from "~/hooks/useHydrated";
import { abilitiesShort } from "~/modules/in-game-lists/abilities";
import type {
	Ability as AbilityType,
	BuildAbilitiesTupleWithUnknown,
	MainWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import { isAbility } from "~/modules/in-game-lists/utils";
import {
	ANGLE_SHOOTER_ID,
	BIG_BUBBLER_ID,
	INK_MINE_ID,
	INK_STORM_ID,
	KILLER_WAIL_ID,
	POINT_SENSOR_ID,
	TORPEDO_ID,
	TOXIC_MIST_ID,
	weaponIdToCategory,
} from "~/modules/in-game-lists/weapon-ids";
import {
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	ANALYZER_URL,
	mainWeaponImageUrl,
	navIconUrl,
	weaponParamsPage,
} from "~/utils/urls";
import { LinkButton, SendouButton } from "../../../components/elements/Button";
import { SendouPopover } from "../../../components/elements/Popover";
import { metaTags, ogPageImage } from "../../../utils/remix";
import {
	damageTypeToWeaponType,
	LDE_CLOCK_INTENSITY,
	MAX_AP,
	TENACITY_PLAYER_DEFICITS,
} from "../analyzer-constants";
import { useAnalyzeBuild } from "../analyzer-hooks";
import { analyzerSearchParams } from "../analyzer-search-params";
import type {
	AbilityPoints,
	AnalyzedBuild,
	Damage,
	DamageType,
	SpecialEffectType,
	Stat,
	SubWeaponDamage,
} from "../analyzer-types";
import { INK_CONSUME_TYPES } from "../analyzer-types";
import { PerInkTankGrid } from "../components/PerInkTankGrid";
import { isMainOnlyAbility, isStackableAbility } from "../core/ability-points";
import {
	ABILITIES_WITHOUT_CHUNKS,
	getAbilityChunksMapAsArray,
} from "../core/abilityChunksCalc";
import {
	lastDitchEffortIntensityToAp,
	lastDitchEffortIntensityToOpponentPoints,
	SPECIAL_EFFECTS,
} from "../core/specialEffects";
import { buildStats } from "../core/stats";
import { buildIsEmpty, damageIsSubWeaponDamage } from "../core/utils";
import { loader } from "../loaders/analyzer.server";
import styles from "./analyzer.module.css";

export { loader };

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Build Analyzer",
		ogTitle: "Splatoon 3 build analyzer/simulator",
		image: ogPageImage("analyzer"),
		location: args.location,
		description:
			"Analyze and compare Splatoon 3 builds. Find out what exactly each combination of abilities does.",
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "analyzer", "builds"],
	breadcrumb: () => ({
		imgPath: navIconUrl("analyzer"),
		href: ANALYZER_URL,
		type: "IMAGE",
	}),
};

// https://github.com/sendou-ink/sendou.ink/issues/1053
export const shouldRevalidate: ShouldRevalidateFunction = () => false;

export default function BuildAnalyzerShell() {
	const isHydrated = useHydrated();
	const [weaponId] = useSearchParam(analyzerSearchParams, "weapon");

	if (!isHydrated) {
		return <Placeholder />;
	}

	if (weaponId === null) {
		return <AnalyzerWeaponLanding />;
	}

	return <BuildAnalyzerPage mainWeaponId={weaponId} />;
}

function AnalyzerWeaponLanding() {
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["common"]);
	const [params] = useSearchParamsTyped(analyzerSearchParams);

	return (
		<Main bigger>
			<WeaponLanding
				title={t("common:pages.analyzer")}
				backTo="/"
				weapons={data.weapons}
				weaponPoolIds={data.weaponPoolIds}
				weaponHref={(weaponId) =>
					analyzerSearchParams.href(ANALYZER_URL, {
						...params,
						weapon: weaponId,
						category: null,
					})
				}
				categoryHref={(category) =>
					analyzerSearchParams.href(ANALYZER_URL, { ...params, category })
				}
				navItem="analyzer"
			/>
		</Main>
	);
}

function BuildAnalyzerPage({ mainWeaponId }: { mainWeaponId: MainWeaponId }) {
	const user = useUser();
	const { t } = useTranslation(["analyzer", "weapons"]);
	const {
		build,
		build2,
		focusedBuild,
		handleChange,
		analyzed,
		analyzed2,
		focused,
		abilityPoints,
		abilityPoints2,
		ldeIntensity,
		allEffects,
	} = useAnalyzeBuild(mainWeaponId);

	const statKeyToTuple = (key: keyof AnalyzedBuild["stats"]) => {
		return [analyzed.stats[key], analyzed2.stats[key], key] as [
			Stat,
			Stat,
			keyof AnalyzedBuild["stats"],
		];
	};

	const objectShredderSelected = build[2][0] === "OS" || build2[2][0] === "OS";
	const stealthJumpSelected = build[2][0] === "SJ" || build2[2][0] === "SJ";

	// same for both builds as it only depends on the weapon
	const tenacitySecondsToSpecial =
		analyzed.stats.tenacitySecondsToSpecial ??
		analyzed2.stats.tenacitySecondsToSpecial;

	const context = {
		isComparing: !buildIsEmpty(build) && !buildIsEmpty(build2),
		mainWeaponId,
		abilityPoints,
		abilityPoints2,
	};

	const mainWeaponCategoryItems = [
		typeof analyzed.stats.shotSpreadAir === "number" ? (
			<StatCard
				context={context}
				key="jumpShotSpread"
				stat={analyzed.stats.shotSpreadAir}
				title={t("analyzer:stat.jumpShotSpread")}
				suffix="°"
			/>
		) : analyzed.stats.shotSpreadAir ? (
			<StatCard
				context={context}
				key="jumpShotSpread"
				stat={statKeyToTuple("shotSpreadAir")}
				title={t("analyzer:stat.jumpShotSpread")}
				suffix="°"
			/>
		) : null,
		typeof analyzed.stats.shotSpreadGround === "number" ? (
			<StatCard
				context={context}
				key="groundShotSpread"
				stat={analyzed.stats.shotSpreadGround}
				title={t("analyzer:stat.groundShotSpread")}
				suffix="°"
			/>
		) : null,
		// Squeezer
		typeof analyzed.stats.shotAutofireSpreadAir === "number" ? (
			<StatCard
				context={context}
				key="shotAutofireSpreadAir"
				stat={analyzed.stats.shotAutofireSpreadAir}
				title={t("analyzer:stat.shotAutofireSpreadAir")}
				suffix="°"
			/>
		) : analyzed.stats.shotAutofireSpreadAir ? (
			<StatCard
				context={context}
				key="shotAutofireSpreadAir"
				stat={statKeyToTuple("shotAutofireSpreadAir")}
				title={t("analyzer:stat.shotAutofireSpreadAir")}
				suffix="°"
			/>
		) : null,
		typeof analyzed.stats.shotAutofireSpreadGround === "number" ? (
			<StatCard
				context={context}
				key="shotAutofireSpreadGround"
				stat={analyzed.stats.shotAutofireSpreadGround}
				title={t("analyzer:stat.shotAutofireSpreadGround")}
				suffix="°"
			/>
		) : null,

		...INK_CONSUME_TYPES.filter(
			(type) => analyzed.stats[`mainWeaponInkConsumptionPercentage_${type}`],
		).map((type) => (
			<StatCard
				context={context}
				key={`mainWeaponInkConsumptionPercentage_${type}`}
				stat={statKeyToTuple(`mainWeaponInkConsumptionPercentage_${type}`)}
				title={t(`analyzer:stat.mainWeaponInkConsumptionPercentage.${type}`)}
				suffix="%"
			/>
		)),
		analyzed.stats.mainWeaponRollSeconds ? (
			<StatCard
				context={context}
				key="mainWeaponRollSeconds"
				stat={statKeyToTuple("mainWeaponRollSeconds")}
				title={t("analyzer:stat.mainWeaponRollSeconds")}
				suffix={t("analyzer:suffix.seconds")}
				popoverInfo={t("analyzer:stat.mainWeaponRollSeconds.explanation")}
			/>
		) : null,
		typeof analyzed.stats.mainWeaponWhiteInkSeconds === "number" ? (
			<StatCard
				context={context}
				key="whiteInkSeconds"
				stat={analyzed.stats.mainWeaponWhiteInkSeconds}
				title={t("analyzer:stat.whiteInk")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
		typeof analyzed.stats.mainWeaponWhiteInkSecondsHorizontalSwing ===
		"number" ? (
			<StatCard
				context={context}
				key="whiteInkSecondsHorizontalSwing"
				stat={analyzed.stats.mainWeaponWhiteInkSecondsHorizontalSwing}
				title={t("analyzer:stat.whiteInk.horizontalSwing")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
		typeof analyzed.stats.mainWeaponWhiteInkSecondsVerticalSwing ===
		"number" ? (
			<StatCard
				context={context}
				key="whiteInkSecondsVerticalSwing"
				stat={analyzed.stats.mainWeaponWhiteInkSecondsVerticalSwing}
				title={t("analyzer:stat.whiteInk.verticalSwing")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
		typeof analyzed.weapon.brellaCanopyHp === "number" ? (
			<StatCard
				context={context}
				key="brellaCanopyHp"
				stat={analyzed.weapon.brellaCanopyHp}
				title={t("analyzer:stat.canopyHp")}
				suffix={t("analyzer:suffix.hp")}
			/>
		) : null,
		typeof analyzed.weapon.firstRingChargeSeconds === "number" ? (
			<StatCard
				context={context}
				key="firstRingChargeSeconds"
				stat={analyzed.weapon.firstRingChargeSeconds}
				title={t("analyzer:stat.firstRingChargeSeconds")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
		typeof analyzed.weapon.fullChargeSeconds === "number" ? (
			<StatCard
				context={context}
				key="fullChargeSeconds"
				stat={analyzed.weapon.fullChargeSeconds}
				title={t("analyzer:stat.fullChargeSeconds")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
		typeof analyzed.weapon.maxChargeHoldSeconds === "number" ? (
			<StatCard
				context={context}
				key="maxChargeHoldSeconds"
				stat={analyzed.weapon.maxChargeHoldSeconds}
				title={t("analyzer:stat.maxChargeHoldSeconds")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
		typeof analyzed.weapon.firstRingFiringSeconds === "number" ? (
			<StatCard
				context={context}
				key="firstRingFiringSeconds"
				stat={analyzed.weapon.firstRingFiringSeconds}
				title={t("analyzer:stat.firstRingFiringSeconds")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
		typeof analyzed.weapon.fullChargeFiringSeconds === "number" ? (
			<StatCard
				context={context}
				key="fullChargeFiringSeconds"
				stat={analyzed.weapon.fullChargeFiringSeconds}
				title={t("analyzer:stat.fullChargeFiringSeconds")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
		typeof analyzed.weapon.shotsPerSecond === "number" ? (
			<StatCard
				context={context}
				key="shotsPerSecond"
				stat={analyzed.weapon.shotsPerSecond}
				title={t("analyzer:stat.shotsPerSecond")}
				popoverInfo={
					analyzed.weapon.multiShots
						? t("analyzer:stat.shotsPerSecond.burstExplanation")
						: undefined
				}
			/>
		) : null,
		typeof analyzed.weapon.shotsPerSecondSecondaryMode === "number" ? (
			<StatCard
				context={context}
				key="shotsPerSecondSecondaryMode"
				stat={analyzed.weapon.shotsPerSecondSecondaryMode}
				title={t("analyzer:stat.shotsPerSecondSecondaryMode")}
			/>
		) : null,
		typeof analyzed.weapon.brellaCanopyRegenHpPerSecond === "number" ? (
			<StatCard
				context={context}
				key="brellaCanopyRegenHpPerSecond"
				stat={analyzed.weapon.brellaCanopyRegenHpPerSecond}
				title={t("analyzer:stat.canopyRegeneration")}
				suffix={t("analyzer:suffix.hpPerSecond")}
			/>
		) : null,
		typeof analyzed.weapon.brellaCanopyLaunchedDamage === "number" ? (
			<StatCard
				context={context}
				key="brellaCanopyLaunchedDamage"
				stat={analyzed.weapon.brellaCanopyLaunchedDamage}
				title={t("analyzer:stat.canopyLaunchedDamage")}
				suffix={t("analyzer:suffix.hp")}
				popoverInfo={t("analyzer:stat.canopyLaunchedDamage.explanation", {
					seconds: analyzed.weapon.brellaCanopyLaunchedHitIntervalSeconds,
				})}
			/>
		) : null,
		typeof analyzed.weapon.brellaCanopyReturnSeconds === "number" ? (
			<StatCard
				context={context}
				key="brellaCanopyReturnSeconds"
				stat={analyzed.weapon.brellaCanopyReturnSeconds}
				title={t("analyzer:stat.canopyReturn")}
				suffix={t("analyzer:suffix.seconds")}
			/>
		) : null,
	].filter(Boolean);

	const abilityChunksBuild = focusedBuild ?? build;
	// a primary slot-only ability (e.g. Ninja Squid) or Ability Doubler alone leaves abilityPoints at 0
	const showAbilityChunksRequired: boolean = abilityChunksBuild.some(
		(gear) =>
			gear.filter((ability) => !ABILITIES_WITHOUT_CHUNKS.has(ability)).length,
	);

	return (
		<Main bigger className="stack md-plus">
			<WeaponHeader mainWeaponId={mainWeaponId} />
			<div className={styles.container}>
				<div className={styles.leftColumn}>
					<div className="stack md items-center w-full">
						<div className="w-full">
							<SendouTabs
								selectedKey={`build-${focused === 3 ? "compare" : focused}`}
								onSelectionChange={(id) => {
									if (id === "build-1") {
										handleChange({ newFocused: 1 });
									} else if (id === "build-2") {
										handleChange({ newFocused: 2 });
									} else {
										handleChange({ newFocused: 3 });
									}
								}}
								className={styles.subNav}
							>
								<SendouTabList fullWidth>
									<SendouTab id="build-1" data-testid="build1-tab">
										{t("analyzer:build1")}
									</SendouTab>
									<SendouTab id="build-2" data-testid="build2-tab">
										{t("analyzer:build2")}
									</SendouTab>
									<SendouTab id="build-compare" data-testid="ap-tab">
										{t("analyzer:compare")}
									</SendouTab>
								</SendouTabList>
								{[1, 2].map((buildIndex) =>
									focusedBuild ? (
										<SendouTabPanel
											id={`build-${buildIndex}`}
											key={`build-${buildIndex}`}
										>
											<AbilitiesSelector
												selectedAbilities={focusedBuild}
												onChange={(newBuild) => {
													const firstBuildIsEmpty = build
														.flat()
														.every((ability) => ability === "UNKNOWN");

													const buildWasEmptied =
														!firstBuildIsEmpty &&
														newBuild
															.flat()
															.every((ability) => ability === "UNKNOWN") &&
														focused === 1;

													// otherwise build2 would be duplicated
													if (buildWasEmptied) {
														handleChange({
															newBuild: build2,
															newBuild2: newBuild,
															newFocused: 1,
														});
														return;
													}

													const buildKey =
														focused === 1 || firstBuildIsEmpty
															? "newBuild"
															: "newBuild2";
													handleChange({
														[buildKey]: newBuild,
														newFocused: firstBuildIsEmpty ? 1 : undefined,
													});
												}}
											/>
										</SendouTabPanel>
									) : null,
								)}
								<SendouTabPanel id="build-compare">
									<APCompare
										abilityPoints={abilityPoints}
										abilityPoints2={abilityPoints2}
										build={build}
										build2={build2}
									/>
								</SendouTabPanel>
							</SendouTabs>
						</div>
						<EffectsSelector
							build={build}
							build2={build2}
							ldeIntensity={ldeIntensity}
							handleLdeIntensityChange={(newLdeIntensity) =>
								handleChange({ newLdeIntensity })
							}
							handleAddEffect={(newEffect) =>
								handleChange({ newEffects: [...allEffects, newEffect] })
							}
							handleRemoveEffect={(effectToRemove) =>
								handleChange({
									newEffects: allEffects.filter((e) => e !== effectToRemove),
								})
							}
							effects={allEffects}
						/>
						{showAbilityChunksRequired ? (
							<AbilityChunksRequired build={abilityChunksBuild} />
						) : null}
					</div>
				</div>
				<div className="stack md">
					{mainWeaponCategoryItems.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.main")}
							summaryRightContent={
								<div className={styles.weaponInfoBadge}>
									<Image
										path={mainWeaponImageUrl(mainWeaponId)}
										width={20}
										height={20}
										alt={t(`weapons:MAIN_${mainWeaponId}`)}
									/>
									<span className={styles.weaponInfoBadgeText}>
										{t(`weapons:MAIN_${mainWeaponId}`)}
									</span>
								</div>
							}
						>
							{mainWeaponCategoryItems}
						</StatCategory>
					) : null}

					<StatCategory
						title={t("analyzer:stat.category.sub")}
						summaryRightContent={
							<div className={styles.weaponInfoBadge}>
								<SubWeaponImage
									subWeaponId={analyzed.weapon.subWeaponSplId}
									size={20}
								/>
								{t(`weapons:SUB_${analyzed.weapon.subWeaponSplId}`)}
							</div>
						}
					>
						<StatCard
							context={context}
							stat={statKeyToTuple("subWeaponInkConsumptionPercentage")}
							title={t("analyzer:stat.subWeaponInkConsumptionPercentage")}
							suffix="%"
						/>
						<StatCard
							context={context}
							stat={analyzed.stats.subWeaponWhiteInkSeconds}
							title={t("analyzer:stat.whiteInk")}
							suffix={t("analyzer:suffix.seconds")}
						/>
						{analyzed.stats.subVelocity ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subVelocity")}
								title={t("analyzer:stat.sub.velocity")}
							/>
						) : null}
						{analyzed.stats.subFirstPhaseDuration ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subFirstPhaseDuration")}
								title={t("analyzer:stat.sub.firstPhaseDuration")}
								suffix={t("analyzer:suffix.seconds")}
							/>
						) : null}
						{analyzed.stats.subSecondPhaseDuration ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subSecondPhaseDuration")}
								title={t("analyzer:stat.sub.secondPhaseDuration")}
								suffix={t("analyzer:suffix.seconds")}
							/>
						) : null}
						{analyzed.stats.subMarkingTimeInSeconds ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subMarkingTimeInSeconds")}
								title={t("analyzer:stat.sub.markingTimeInSeconds")}
								suffix={t("analyzer:suffix.seconds")}
							/>
						) : null}
						{analyzed.stats.subMarkingRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subMarkingRadius")}
								title={t("analyzer:stat.sub.markingRadius")}
							/>
						) : null}
						{analyzed.stats.subExplosionRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subExplosionRadius")}
								title={t("analyzer:stat.sub.explosionRadius")}
							/>
						) : null}
						{analyzed.stats.subHp ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subHp")}
								title={t("analyzer:stat.sub.hp")}
								suffix={t("analyzer:suffix.hp")}
							/>
						) : null}
						{analyzed.stats.subQsjBoost ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subQsjBoost")}
								title={t("analyzer:stat.sub.qsjBoost")}
								suffix={t("analyzer:abilityPoints.short")}
							/>
						) : null}
					</StatCategory>

					<StatCategory
						title={t("analyzer:stat.category.special")}
						summaryRightContent={
							<div className={styles.weaponInfoBadge}>
								<SpecialWeaponImage
									specialWeaponId={analyzed.weapon.specialWeaponSplId}
									size={20}
								/>
								{t(`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`)}
							</div>
						}
						textBelow={
							analyzed.weapon.specialWeaponSplId === BIG_BUBBLER_ID
								? t("analyzer:bigBubblerExplanation", {
										weapon: t(
											`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
										),
									})
								: undefined
						}
					>
						<StatCard
							context={context}
							stat={statKeyToTuple("specialPoint")}
							title={t("analyzer:stat.specialPoints")}
							suffix={t("analyzer:suffix.specialPointsShort")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("specialLost")}
							title={t("analyzer:stat.specialLost")}
							suffix="%"
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("specialLostSplattedByRP")}
							title={t("analyzer:stat.specialLostSplattedByRP")}
							suffix="%"
						/>
						{tenacitySecondsToSpecial
							? TENACITY_PLAYER_DEFICITS.map((playerDeficit) => (
									<StatCard
										key={`tenacitySecondsToSpecial-${playerDeficit}`}
										context={context}
										stat={tenacitySecondsToSpecial[playerDeficit]}
										title={t("analyzer:stat.tenacitySecondsToSpecial", {
											count: playerDeficit,
										})}
										suffix={t("analyzer:suffix.seconds")}
										staticValueAbility="T"
										popoverInfo={t(
											"analyzer:stat.tenacitySecondsToSpecial.explanation",
											{
												teamPlayerCount: FULL_GROUP_SIZE - playerDeficit,
												opponentPlayerCount: FULL_GROUP_SIZE,
											},
										)}
									/>
								))
							: null}
						{analyzed.stats.specialDurationInSeconds ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialDurationInSeconds")}
								title={t("analyzer:stat.special.duration", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
								suffix={t("analyzer:suffix.seconds")}
								popoverInfo={
									analyzed.weapon.specialWeaponSplId === INK_STORM_ID
										? t("analyzer:stat.special.duration.inkStormExplanation")
										: analyzed.weapon.specialWeaponSplId === KILLER_WAIL_ID
											? t("analyzer:stat.special.duration.killerWail")
											: undefined
								}
							/>
						) : null}
						{analyzed.stats.specialDamageDistance ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialDamageDistance")}
								title={t("analyzer:stat.special.damageDistance", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
							/>
						) : null}
						{analyzed.stats.specialPaintRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialPaintRadius")}
								title={t("analyzer:stat.special.paintRadius", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
							/>
						) : null}
						{analyzed.stats.specialFieldHp ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialFieldHp")}
								title={t("analyzer:stat.special.shieldHp", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
								suffix={t("analyzer:suffix.hp")}
							/>
						) : null}
						{analyzed.stats.specialDeviceHp ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialDeviceHp")}
								title={t("analyzer:stat.special.deviceHp", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
								suffix={t("analyzer:suffix.hp")}
							/>
						) : null}
						{analyzed.stats.specialHookInkConsumptionPercentage ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialHookInkConsumptionPercentage")}
								title={t("analyzer:stat.special.inkConsumptionHook", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
								suffix="%"
							/>
						) : null}
						{analyzed.stats.specialInkConsumptionPerSecondPercentage ? (
							<StatCard
								context={context}
								stat={statKeyToTuple(
									"specialInkConsumptionPerSecondPercentage",
								)}
								title={t("analyzer:stat.special.inkConsumptionPerSecond", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
								suffix="%"
							/>
						) : null}
						{analyzed.stats.specialReticleRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialReticleRadius")}
								title={t("analyzer:stat.special.reticleRadius", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
							/>
						) : null}
						{analyzed.stats.specialThrowDistance ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialThrowDistance")}
								title={t("analyzer:stat.special.throwDistance", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
							/>
						) : null}
						{analyzed.stats.specialMoveSpeed ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialMoveSpeed")}
								title={t("analyzer:stat.special.moveSpeed", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
							/>
						) : null}
						{analyzed.stats.specialAutoChargeRate ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialAutoChargeRate")}
								title={t("analyzer:stat.special.autoChargeRate", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
							/>
						) : null}
						{analyzed.stats.specialMaxRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialMaxRadius")}
								title={t("analyzer:stat.special.maxRadius", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
								popoverInfo={t("analyzer:stat.special.maxRadius.explanation")}
							/>
						) : null}
						{analyzed.stats.specialRadiusRangeMin ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialRadiusRangeMin")}
								title={t("analyzer:stat.special.radiusRangeMin", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
							/>
						) : null}
						{analyzed.stats.specialRadiusRangeMax ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialRadiusRangeMax")}
								title={t("analyzer:stat.special.radiusRangeMax", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
							/>
						) : null}
						{analyzed.stats.specialPowerUpDuration ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialPowerUpDuration")}
								title={t("analyzer:stat.special.powerUpDuration", {
									weapon: t(
										`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
									),
								})}
								suffix={t("analyzer:suffix.seconds")}
							/>
						) : null}
					</StatCategory>
					<StatCategory
						title={t("analyzer:stat.category.subDef")}
						textBelow={t("analyzer:trackingSubDefExplanation")}
					>
						<StatCard
							context={context}
							stat={statKeyToTuple("subDefToxicMistMovementReduction")}
							title={t("analyzer:stat.movementReduction", {
								weapon: t(`weapons:SUB_${TOXIC_MIST_ID}`),
							})}
							suffix="%"
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("subDefPointSensorMarkedTimeInSeconds")}
							title={t("analyzer:stat.markedTime", {
								weapon: t(`weapons:SUB_${POINT_SENSOR_ID}`),
							})}
							suffix={t("analyzer:suffix.seconds")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("subDefInkMineMarkedTimeInSeconds")}
							title={t("analyzer:stat.markedTime", {
								weapon: t(`weapons:SUB_${INK_MINE_ID}`),
							})}
							suffix={t("analyzer:suffix.seconds")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("subDefAngleShooterMarkedTimeInSeconds")}
							title={t("analyzer:stat.markedTime", {
								weapon: t(`weapons:SUB_${ANGLE_SHOOTER_ID}`),
							})}
							suffix={t("analyzer:suffix.seconds")}
						/>
					</StatCategory>

					{analyzed.stats.subWeaponDefenseDamages.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.subWeaponDefenseDamages")}
							containerClassName={styles.tableContainer}
							textBelow={t("analyzer:damageSubDefExplanation")}
						>
							{(["SRU"] as const).some(
								(ability) => (abilityPoints.get(ability) ?? 0) > 0,
							) ? (
								<div className={styles.statCardHighlighted} />
							) : null}
							<DamageTable
								showPopovers
								values={analyzed.stats.subWeaponDefenseDamages}
								comparisonValues={
									analyzed2.stats.subWeaponDefenseDamages.some(
										(dmg, i) =>
											dmg.value !==
												analyzed.stats.subWeaponDefenseDamages[i].value &&
											dmg.baseValue !== dmg.value,
									)
										? analyzed2.stats.subWeaponDefenseDamages
										: undefined
								}
							/>
						</StatCategory>
					) : null}

					{analyzed.stats.damages.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.damage")}
							containerClassName={styles.tableContainer}
							textBelow={
								analyzed.stats.damages.some(
									(damage) => typeof damage.secondsToSplat === "number",
								)
									? t("analyzer:damage.toSplatTimeExplanation")
									: undefined
							}
						>
							<DamageTable
								values={analyzed.stats.damages}
								multiShots={analyzed.weapon.multiShots}
							/>
						</StatCategory>
					) : null}

					{analyzed.stats.specialWeaponDamages.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.special.damage", {
								specialWeapon: t(
									`weapons:SPECIAL_${analyzed.weapon.specialWeaponSplId}`,
								),
							})}
							containerClassName={styles.tableContainer}
							isHighlighted={
								analyzed.stats.specialDamageDistance
									? analyzed.stats.specialDamageDistance.value !==
										analyzed.stats.specialDamageDistance.baseValue
									: false
							}
						>
							<DamageTable values={analyzed.stats.specialWeaponDamages} />
						</StatCategory>
					) : null}

					{analyzed.stats.fullInkTankOptions.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.actionsPerInkTank")}
							containerClassName={styles.tableContainer}
						>
							{(["ISM", "ISS"] as const).some(
								(ability) => (abilityPoints.get(ability) ?? 0) > 0,
							) ? (
								<div className={styles.statCardHighlighted} />
							) : null}
							<ConsumptionTable
								isComparing={context.isComparing}
								options={[
									analyzed.stats.fullInkTankOptions,
									analyzed2.stats.fullInkTankOptions,
								]}
								subWeaponId={analyzed.weapon.subWeaponSplId}
							/>
							<div className="mt-4 flex justify-end">
								<PerInkTankGrid weaponSplId={mainWeaponId} />
							</div>
						</StatCategory>
					) : null}

					<StatCategory
						title={t("analyzer:stat.category.movement")}
						testId="movement-category"
					>
						<StatCard
							context={context}
							title={t("analyzer:attribute.weight")}
							stat={t(`analyzer:attribute.weight.${analyzed.weapon.speedType}`)}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("swimSpeed")}
							title={t("analyzer:stat.swimSpeed")}
							testId="swim-speed"
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("swimSpeedHoldingRainmaker")}
							title={t("analyzer:stat.swimSpeedHoldingRainmaker")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("runSpeed")}
							title={t("analyzer:stat.runSpeed")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("runSpeedHoldingRainmaker")}
							title={t("analyzer:stat.runSpeedHoldingRainmaker")}
						/>
						{analyzed.stats.shootingRunSpeed ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("shootingRunSpeed")}
								title={t("analyzer:stat.shootingRunSpeed")}
							/>
						) : null}
						{analyzed.stats.shootingRunSpeedCharging ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("shootingRunSpeedCharging")}
								title={t("analyzer:stat.shootingRunSpeedCharging")}
							/>
						) : null}
						{analyzed.stats.shootingRunSpeedFullCharge ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("shootingRunSpeedFullCharge")}
								title={t("analyzer:stat.shootingRunSpeedFullCharge")}
							/>
						) : null}
						{analyzed.stats.shootingRunSpeedSecondaryMode ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("shootingRunSpeedSecondaryMode")}
								title={t("analyzer:stat.shootingRunSpeedSecondaryMode")}
							/>
						) : null}
						<StatCard
							context={context}
							stat={statKeyToTuple("squidSurgeChargeFrames")}
							title={t("analyzer:stat.squidSurgeChargeFrames")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("squidRollSpeedRetained")}
							title={t("analyzer:stat.squidRollSpeedRetained")}
							suffix="%"
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("runSpeedInEnemyInk")}
							title={t("analyzer:stat.runSpeedInEnemyInk")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("jumpHeightInEnemyInk")}
							title={t("analyzer:stat.jumpHeightInEnemyInk")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("framesBeforeTakingDamageInEnemyInk")}
							title={t("analyzer:stat.framesBeforeTakingDamageInEnemyInk")}
							popoverInfo={t(
								"analyzer:stat.framesBeforeTakingDamageInEnemyInk.explanation",
							)}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("damageTakenInEnemyInkPerSecond")}
							title={t("analyzer:stat.damageTakenInEnemyInkPerSecond")}
							suffix={t("analyzer:suffix.hp")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("enemyInkDamageLimit")}
							title={t("analyzer:stat.enemyInkDamageLimit")}
							suffix={t("analyzer:suffix.hp")}
						/>
					</StatCategory>

					<StatCategory title={t("analyzer:stat.category.misc")}>
						<StatCard
							context={context}
							stat={statKeyToTuple("squidFormInkRecoverySeconds")}
							title={t("analyzer:stat.squidFormInkRecoverySeconds")}
							suffix={t("analyzer:suffix.seconds")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("humanoidFormInkRecoverySeconds")}
							title={t("analyzer:stat.humanoidFormInkRecoverySeconds")}
							suffix={t("analyzer:suffix.seconds")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("quickRespawnTime")}
							title={t("analyzer:stat.quickRespawnTime")}
							suffix={t("analyzer:suffix.seconds")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("quickRespawnTimeSplattedByRP")}
							title={t("analyzer:stat.quickRespawnTimeSplattedByRP")}
							suffix={t("analyzer:suffix.seconds")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("superJumpTimeGroundFrames")}
							title={t("analyzer:stat.superJumpTimeGround")}
						/>
						<StatCard
							context={context}
							stat={statKeyToTuple("superJumpTimeTotal")}
							title={t("analyzer:stat.superJumpTimeTotal")}
							suffix={t("analyzer:suffix.seconds")}
							popoverInfo={
								stealthJumpSelected
									? t("analyzer:stat.superJumpTimeTotal.stealthJumpExplanation")
									: undefined
							}
						/>
					</StatCategory>
					{objectShredderSelected ? (
						<Link
							className={styles.noticeableLink}
							to={objectDamageCalculatorPage(mainWeaponId)}
						>
							<Image
								path={navIconUrl("object-damage-calculator")}
								width={24}
								height={24}
								alt=""
								containerClassName={styles.noticeableLinkIcon}
							/>
							{t("analyzer:objCalcAd")}
						</Link>
					) : null}
					{!buildIsEmpty(abilityChunksBuild) ? (
						<div className={styles.buildActions}>
							{user && focusedBuild ? (
								<Link
									className={styles.noticeableLink}
									to={userNewBuildPage(user, {
										weapon: mainWeaponId,
										build: focusedBuild,
									})}
									data-testid="new-build-prompt"
								>
									<Image
										path={navIconUrl("builds")}
										width={24}
										height={24}
										alt=""
										containerClassName={styles.noticeableLinkIcon}
									/>
									{t("analyzer:newBuildPrompt")}
								</Link>
							) : null}
							<BuildExport
								mainWeaponId={mainWeaponId}
								build={abilityChunksBuild}
							/>
						</div>
					) : null}
					<div className="stack horizontal justify-between items-center w-full">
						<LinkButton
							to={weaponParamsPage(
								weaponToSelectedWeapon(mainWeaponId, t).paramsSlug,
							)}
							variant="minimal"
							size="small"
							icon={<SlidersHorizontal />}
						>
							{t("analyzer:rawParameters")}
						</LinkButton>
						<div className={styles.patch}>
							{t("analyzer:patch")} {CURRENT_PATCH}
						</div>
					</div>
				</div>
			</div>
		</Main>
	);
}

function WeaponHeader({ mainWeaponId }: { mainWeaponId: MainWeaponId }) {
	const { t } = useTranslation(["analyzer", "weapons", "common"]);
	const [params] = useSearchParamsTyped(analyzerSearchParams);

	return (
		<PageHeader
			image={
				<CircleBackdrop>
					<WeaponImage weaponSplId={mainWeaponId} variant="build" size={36} />
				</CircleBackdrop>
			}
			title={t(`weapons:MAIN_${mainWeaponId}`)}
			subtitle={
				<>
					<Image path={navIconUrl("analyzer")} size={16} alt="" />
					{t("common:pages.analyzer")}
				</>
			}
			back={
				<BackLink
					to={analyzerSearchParams.href(ANALYZER_URL, {
						...params,
						weapon: null,
						category: weaponIdToCategory(mainWeaponId),
					})}
					state={{ focusSearch: true } satisfies WeaponLandingState}
				/>
			}
		/>
	);
}

function BuildExport({
	mainWeaponId,
	build,
}: {
	mainWeaponId: MainWeaponId;
	build: BuildAbilitiesTupleWithUnknown;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<BuildImageExportDialog
			trigger={
				<SendouButton
					size="small"
					variant="outlined"
					icon={<HardDriveDownload />}
					testId="export-build-button"
				>
					{t("common:imageExport.export")}
				</SendouButton>
			}
			build={{
				abilities: build,
				weapons: [{ weaponSplId: mainWeaponId, isTop500: 0 }],
				modes: null,
				description: null,
				headGearSplId: null,
				clothesGearSplId: null,
				shoesGearSplId: null,
				updatedAt: dateToDatabaseTimestamp(new Date()),
			}}
		/>
	);
}

interface StatChartProps {
	statKey?: keyof AnalyzedBuild["stats"];
	subWeaponId?: SubWeaponId;
	modifiedBy: AbilityType[];
	title: string;
	valueSuffix?: string;
	mainWeaponId: MainWeaponId;
	simple?: boolean;
	/** Marks where the current build(s) sit on the curve: `x` ability points, `y` stat value. */
	highlight?: Array<{ x: number; y: number }>;
	triggerClassName?: string;
}

function StatChartPopover(props: StatChartProps) {
	return (
		<SendouPopover
			popoverClassName={styles.statPopover}
			trigger={
				<SendouButton
					shape="circle"
					variant="minimal"
					size={props.simple ? "miniscule" : "small"}
					icon={<ChartSpline />}
					className={props.triggerClassName}
				/>
			}
		>
			<h2 className="text-center text-lg">{props.title}</h2>
			<StatChart {...props} />
		</SendouPopover>
	);
}

function StatChart({
	statKey,
	modifiedBy,
	title,
	valueSuffix,
	mainWeaponId,
	subWeaponId,
	highlight,
}: StatChartProps) {
	const { t } = useTranslation(["analyzer"]);

	const stackableAbility = modifiedBy.find(isStackableAbility)!;
	const mainOnlyAbility = modifiedBy.find(isMainOnlyAbility);
	const series = statKey
		? statKeyGraphSeries({
				stackableAbility,
				mainOnlyAbility,
				statKey,
				mainWeaponId,
			})
		: typeof subWeaponId === "number"
			? subDefenseGraphSeries({
					subWeaponId,
					distanceLabel: t("analyzer:damage.header.distance"),
				})
			: [];

	// prevent crash but this should not happen
	if (series.length === 0) {
		logger.error("no chart series");
		return null;
	}

	return (
		<LineChart
			series={series}
			xAxis={{ type: "number", suffix: t("analyzer:abilityPoints.short") }}
			formatValue={(value) => `${value}${valueSuffix ?? ""}`}
			highlight={highlight}
			interactive
			className={styles.statChart}
			ariaLabel={title}
		/>
	);
}

function statKeyGraphSeries({
	stackableAbility,
	mainOnlyAbility,
	statKey,
	mainWeaponId,
}: {
	stackableAbility: AbilityType;
	mainOnlyAbility: AbilityType | undefined;
	statKey: keyof AnalyzedBuild["stats"];
	mainWeaponId: MainWeaponId;
}) {
	const analyzedBuilds = R.times(MAX_AP + 1, (i) =>
		buildStats({
			abilityPoints: new Map([[stackableAbility, i]]),
			weaponSplId: mainWeaponId,
			mainOnlyAbilities: [],
			hasTacticooler: false,
		}),
	);

	const result: LineChartSeries[] = [
		{
			label: <Ability ability={stackableAbility} size="TINY" />,
			points: analyzedBuilds.map((a, i) => ({
				x: i,
				y: (a.stats[statKey] as Stat).value,
			})),
		},
	];

	if (mainOnlyAbility) {
		const mainOnlyAbilityAnalyzedBuilds = R.times(MAX_AP + 1, (i) =>
			buildStats({
				abilityPoints: new Map([[stackableAbility, i]]),
				weaponSplId: mainWeaponId,
				mainOnlyAbilities: [mainOnlyAbility],
				hasTacticooler: false,
			}),
		);

		result.push({
			label: (
				<div className="stack horizontal">
					<Ability ability={stackableAbility} size="TINY" />
					<Ability ability={mainOnlyAbility} size="TINY" />
				</div>
			),
			points: mainOnlyAbilityAnalyzedBuilds.map((a, i) => ({
				x: i,
				y: (a.stats[statKey] as Stat).value,
			})),
		});
	}

	return result;
}

const damageToKey = (damage: SubWeaponDamage) => {
	if (typeof damage.distance === "number") {
		return `${damage.distance},${damage.baseValue}`;
	}

	return `${damage.distance!.join(",")},${damage.baseValue}`;
};
function subDefenseGraphSeries({
	subWeaponId,
	distanceLabel,
}: {
	subWeaponId: SubWeaponId;
	distanceLabel: string;
}) {
	const analyzedBuilds = R.times(MAX_AP + 1, (i) =>
		buildStats({
			abilityPoints: new Map([["SRU", i]]),
			weaponSplId: 0,
			mainOnlyAbilities: [],
			hasTacticooler: false,
		}),
	);

	const distanceKeys = R.unique(
		analyzedBuilds[0].stats.subWeaponDefenseDamages
			.filter((d) => (d as SubWeaponDamage).subWeaponId === subWeaponId)
			.filter((d) => d.value < 100)
			.map((d) => damageToKey(d)),
	);

	const result: LineChartSeries[] = [];

	for (const key of distanceKeys) {
		const distance = key.split(",")[0];

		result.push({
			label: `${distanceLabel}: ${distance}`,
			points: analyzedBuilds.map((a, i) => ({
				x: i,
				y:
					a.stats.subWeaponDefenseDamages.find(
						(d) =>
							(d as SubWeaponDamage).subWeaponId === subWeaponId &&
							damageToKey(d) === key,
					)?.value ?? 0,
			})),
		});
	}

	return result;
}

function APCompare({
	abilityPoints,
	abilityPoints2,
	build,
	build2,
}: {
	abilityPoints: AbilityPoints;
	abilityPoints2: AbilityPoints;
	build: BuildAbilitiesTupleWithUnknown;
	build2: BuildAbilitiesTupleWithUnknown;
}) {
	const { t } = useTranslation(["analyzer"]);

	const buildMains = build
		.flat()
		.filter((ability) => !isStackableAbility(ability) && ability !== "UNKNOWN");
	const build2Mains = build2
		.flat()
		.filter((ability) => !isStackableAbility(ability) && ability !== "UNKNOWN");

	const hasAtLeastOneMainOnlyAbility =
		buildMains.length > 0 || build2Mains.length > 0;

	return (
		<div className={styles.apCompare}>
			{hasAtLeastOneMainOnlyAbility ? (
				<>
					<div className={styles.apCompareMains}>
						{buildMains.map((ability) => (
							<Ability key={ability} ability={ability} size="TINY" />
						))}
					</div>
					<div />
					<div className={styles.apCompareMains}>
						{build2Mains.map((ability) => (
							<Ability key={ability} ability={ability} size="TINY" />
						))}
					</div>
				</>
			) : null}
			{([...abilitiesShort, "UNKNOWN"] as const).map((ability) => {
				const ap = abilityPoints.get(ability) ?? 0;
				const ap2 = abilityPoints2.get(ability) ?? 0;

				if (!ap && !ap2) return null;

				return (
					<React.Fragment key={ability}>
						<div
							className={clsx("justify-self-end", {
								invisible: !ap,
							})}
							data-testid="ap-compare-1"
						>
							{ap}
							{t("analyzer:abilityPoints.short")}
						</div>
						<div
							className={clsx(
								styles.apCompareBar,
								"justify-self-end",
								ap >= ap2 && styles.better,
							)}
							style={{ width: `${ap}px` }}
						/>
						<Ability ability={ability} size="TINY" />
						<div
							className={clsx(styles.apCompareBar, ap <= ap2 && styles.better)}
							style={{ width: `${ap2}px` }}
						/>
						<div
							className={clsx({ invisible: !ap2 })}
							data-testid="ap-compare-2"
						>
							{ap2}
							{t("analyzer:abilityPoints.short")}
						</div>
					</React.Fragment>
				);
			})}
		</div>
	);
}

function EffectsSelector({
	build,
	build2,
	effects,
	ldeIntensity,
	handleLdeIntensityChange,
	handleAddEffect,
	handleRemoveEffect,
}: {
	build: BuildAbilitiesTupleWithUnknown;
	build2: BuildAbilitiesTupleWithUnknown;
	effects: Array<SpecialEffectType>;
	ldeIntensity: number;
	handleLdeIntensityChange: (newLdeIntensity: number) => void;
	handleAddEffect: (effect: SpecialEffectType) => void;
	handleRemoveEffect: (effect: SpecialEffectType) => void;
}) {
	const { t } = useTranslation(["weapons", "game-misc"]);
	const effectsToShow = SPECIAL_EFFECTS.filter(
		(effect) =>
			!isAbility(effect.type) ||
			build.flat().includes(effect.type) ||
			build2.flat().includes(effect.type),
	).reverse(); // reverse to show Tacticooler first as it always shows

	const effectLabel = (effect: SpecialEffectType) => {
		if (isAbility(effect)) return t(`game-misc:ABILITY_${effect}`);
		if (effect === "AURA") return "Aura";

		return t("weapons:SPECIAL_15");
	};

	return (
		<div className={styles.effectsSelector}>
			{effectsToShow.map((effect) => {
				return (
					<React.Fragment key={effect.type}>
						<div>
							{isAbility(effect.type) ? (
								<Ability ability={effect.type} size="SUB" />
							) : effect.type === "AURA" ? (
								<span className="text-xs font-bold">AURA</span>
							) : (
								<SpecialWeaponImage specialWeaponId={15} size={32} />
							)}
						</div>
						<div>
							{effect.type === "LDE" ? (
								<LdeIntensitySelect
									ldeIntensity={ldeIntensity}
									onChange={handleLdeIntensityChange}
								/>
							) : (
								<SendouSwitch
									size="large"
									aria-label={effectLabel(effect.type)}
									isSelected={effects.includes(effect.type)}
									onChange={(isSelected) =>
										isSelected
											? handleAddEffect(effect.type)
											: handleRemoveEffect(effect.type)
									}
								/>
							)}
						</div>
					</React.Fragment>
				);
			})}
		</div>
	);
}

function LdeIntensitySelect({
	ldeIntensity,
	onChange,
}: {
	ldeIntensity: number;
	onChange: (newLdeIntensity: number) => void;
}) {
	const { t } = useTranslation(["analyzer"]);

	const intensityLabel = (intensity: number) => {
		if (intensity === 0) return t("analyzer:lde.inactive");

		const activation =
			intensity === LDE_CLOCK_INTENSITY
				? t("analyzer:lde.secondsLeft")
				: t("analyzer:lde.points", {
						points: lastDitchEffortIntensityToOpponentPoints(intensity),
					});
		const ap = lastDitchEffortIntensityToAp(intensity);

		return `${activation} (+${ap} ${t("analyzer:abilityPoints.short")})`;
	};

	return (
		<SendouSelect
			selectedKey={ldeIntensity}
			onSelectionChange={(intensity) => onChange(Number(intensity))}
			aria-label="Last-Ditch Effort intensity"
			className={styles.ldeIntensitySelect}
		>
			{R.times(LDE_CLOCK_INTENSITY + 1, (intensity) => (
				<SendouSelectItem key={intensity} id={intensity}>
					{intensityLabel(intensity)}
				</SendouSelectItem>
			))}
		</SendouSelect>
	);
}

function AbilityChunksRequired({
	build,
}: {
	build: BuildAbilitiesTupleWithUnknown;
}) {
	const { t } = useTranslation("analyzer");
	const abilityChunksMapAsArray = getAbilityChunksMapAsArray(build);

	return (
		<details className="w-full">
			<summary className={styles.apSummary}>{t("abilityChunks")}</summary>
			<div className="stack sm horizontal flex-wrap mt-4">
				{abilityChunksMapAsArray.map((a) => {
					const mainAbilityName = a[0];
					const numChunksRequired = a[1];

					return (
						<div
							key={`abilityChunksRequired_${mainAbilityName}`}
							className="stack items-center"
						>
							<Ability ability={mainAbilityName} size="TINY" />
							<div className={styles.apText}>{numChunksRequired}</div>
						</div>
					);
				})}
			</div>
		</details>
	);
}

function StatCategory({
	title,
	children,
	containerClassName = styles.statCollection,
	textBelow,
	summaryRightContent,
	testId,
	isHighlighted = false,
}: {
	title: string;
	children: React.ReactNode;
	containerClassName?: string;
	textBelow?: string;
	summaryRightContent?: React.ReactNode;
	testId?: string;
	isHighlighted?: boolean;
}) {
	return (
		<details className={styles.details}>
			<summary
				className={clsx(styles.summary, {
					[styles.summaryHighlighted]: isHighlighted,
				})}
				data-testid={testId}
			>
				{title}
				{summaryRightContent}
			</summary>
			<div className={containerClassName}>{children}</div>
			{textBelow ? (
				<div className={styles.statCategoryExplanation}>{textBelow}</div>
			) : null}
		</details>
	);
}

type StatTuple<T = number> = [Stat<T>, Stat<T>, keyof AnalyzedBuild["stats"]];
function StatCard({
	title,
	stat,
	suffix,
	popoverInfo,
	testId,
	staticValueAbility,
	context: { mainWeaponId, abilityPoints, abilityPoints2, isComparing },
}: {
	title: string;
	stat: StatTuple | StatTuple<string> | number | string;
	suffix?: string;
	popoverInfo?: string;
	testId?: string;
	/** Ability the stat is tied to, shown for stats that have a static value */
	staticValueAbility?: AbilityType;
	context: {
		mainWeaponId: MainWeaponId;
		abilityPoints: AbilityPoints;
		abilityPoints2: AbilityPoints;
		isComparing: boolean;
	};
}) {
	const { t } = useTranslation("analyzer");

	const isStaticValue = typeof stat === "number" || typeof stat === "string";
	const baseValue = isStaticValue ? stat : stat[0].baseValue;

	const showBuildValue = () => {
		if (isStaticValue) return false;
		if (isComparing) return true;

		// baseValue === value can happen with Ninja Squid + stacked swim speed; still show the build value
		return [stat[0].modifiedBy].flat().some((ability) => {
			const hasStackable = (abilityPoints.get(ability) ?? 0) > 0;
			const hasEffect = baseValue !== stat[0].value;

			return hasEffect || hasStackable;
		});
	};

	const showComparison = isComparing && !isStaticValue;

	const isHighlighted = () => {
		if (!showComparison) return showBuildValue();

		return (
			stat[0].value !== stat[0].baseValue || stat[1].value !== stat[1].baseValue
		);
	};

	const modifiedBy = isStaticValue ? [] : [stat[0].modifiedBy].flat();

	const stackableAbility = modifiedBy.find(isStackableAbility);
	const highlight = (() => {
		if (isStaticValue || !stackableAbility || !showBuildValue())
			return undefined;

		const builds = [
			[abilityPoints, stat[0].value],
			...(isComparing ? ([[abilityPoints2, stat[1].value]] as const) : []),
		] as const;

		const points: Array<{ x: number; y: number }> = [];
		for (const [ap, value] of builds) {
			if (typeof value !== "number") continue;
			points.push({
				x: Math.min(ap.get(stackableAbility) ?? 0, MAX_AP),
				y: value,
			});
		}

		return points.length > 0 ? points : undefined;
	})();

	return (
		<div
			className={clsx(
				styles.statCard,
				isHighlighted() && styles.statCardHighlighted,
			)}
			data-testid={testId}
		>
			<div className={styles.statCardTitleAndValueContainer}>
				<h2 className={styles.statCardTitle}>
					{title}{" "}
					{popoverInfo ? (
						<SendouPopover
							trigger={
								<SendouButton className={styles.statCardPopoverTrigger}>
									?
								</SendouButton>
							}
						>
							{popoverInfo}
						</SendouPopover>
					) : null}
				</h2>
				<div className={styles.statCardValues}>
					<div className={styles.statCardValue}>
						<h4 className={styles.statCardValueTitle}>
							{typeof stat === "number"
								? t("value")
								: showComparison
									? t("build1")
									: t("base")}
						</h4>{" "}
						<div
							className={styles.statCardValueNumber}
							data-testid={testId ? `${testId}-base` : undefined}
						>
							{showComparison ? (stat as StatTuple)[0].value : baseValue}
							{suffix}
						</div>
					</div>
					{showBuildValue() ? (
						<div className={styles.statCardValue}>
							<h4
								className={styles.statCardValueTitle}
								data-testid={testId ? `${testId}-build-title` : undefined}
							>
								{showComparison ? t("build2") : t("build")}
							</h4>{" "}
							<div className={styles.statCardValueNumber}>
								{(stat as StatTuple)[showComparison ? 1 : 0].value}
								{suffix}
							</div>
						</div>
					) : null}
				</div>
			</div>
			{/* always render this so it reserves space */}
			<div className={styles.statCardAbilityContainer}>
				{isStaticValue ? (
					staticValueAbility ? (
						<ModifiedByAbilities abilities={staticValueAbility} />
					) : null
				) : (
					<>
						<ModifiedByAbilities abilities={stat[0].modifiedBy} />
						<StatChartPopover
							statKey={stat[2]}
							modifiedBy={modifiedBy}
							title={title}
							valueSuffix={suffix}
							mainWeaponId={mainWeaponId}
							highlight={highlight}
							triggerClassName={styles.statCardAction}
							simple
						/>
					</>
				)}
			</div>
		</div>
	);
}

function ModifiedByAbilities({ abilities }: { abilities: Stat["modifiedBy"] }) {
	const abilitiesArray = Array.isArray(abilities) ? abilities : [abilities];

	return (
		<div className="stack horizontal sm items-center justify-center">
			{abilitiesArray.map((ability) => (
				<Ability key={ability} ability={ability} size="SUBTINY" />
			))}
		</div>
	);
}

function DamageTable({
	values,
	comparisonValues,
	multiShots,
	showPopovers = false,
}: {
	values:
		| AnalyzedBuild["stats"]["damages"]
		| AnalyzedBuild["stats"]["subWeaponDefenseDamages"];
	comparisonValues?:
		| AnalyzedBuild["stats"]["damages"]
		| AnalyzedBuild["stats"]["subWeaponDefenseDamages"];
	multiShots?: AnalyzedBuild["weapon"]["multiShots"];
	showPopovers?: boolean;
}) {
	const { t } = useTranslation(["weapons", "analyzer"]);

	const showDistanceColumn = values.some((val) => val.distance);

	const firstRow = values.at(0);
	invariant(firstRow, "no damage rows found");

	const showDamageColumn =
		!damageIsSubWeaponDamage(firstRow) ||
		// essentially checking that we are using some sub resistance up
		values.some((val) => val.value !== (val as any).baseValue);

	const renderedDamagesTypes = new Set<SubWeaponId>();
	const renderPopover = (damage: Damage, subWeaponId: SubWeaponId) => {
		if (damage.value >= 100) return false;
		if (renderedDamagesTypes.has(subWeaponId)) return false;

		renderedDamagesTypes.add(subWeaponId);

		return true;
	};

	const multiShotValues = (
		damage: AnalyzedBuild["stats"]["damages"][number],
	) => {
		// initially only Dread Wringer
		const isAsymmetric = values.some(
			(value) => value.type === "DIRECT_SECONDARY_MIN",
		);

		if (!isAsymmetric) return new Array(multiShots).fill(damage.value);

		const otherKey: DamageType =
			damage.type === "DIRECT_MAX"
				? "DIRECT_SECONDARY_MAX"
				: "DIRECT_SECONDARY_MIN";

		const secondaryDamage = values.find((value) => value.type === otherKey);
		invariant(secondaryDamage, "secondary damage not found");

		return [damage.value, secondaryDamage.value];
	};

	return (
		<Table>
			<thead>
				<tr>
					<th>{t("analyzer:damage.header.type")}</th>
					{showDistanceColumn ? (
						<th>{t("analyzer:damage.header.distance")}</th>
					) : null}
					{damageIsSubWeaponDamage(firstRow) ? (
						<th>
							{comparisonValues
								? t("analyzer:damage.header.baseDamage.short")
								: t("analyzer:damage.header.baseDamage")}
						</th>
					) : null}
					{showDamageColumn ? (
						<th>{t("analyzer:damage.header.damage")}</th>
					) : null}
					{showPopovers ? <th /> : null}
				</tr>
			</thead>
			<tbody>
				{values.map((val, i) => {
					if (val.type.startsWith("DIRECT_SECONDARY")) return null;

					const damage = (
						damageValue: AnalyzedBuild["stats"]["damages"][number],
					) =>
						multiShots && damageTypeToWeaponType[damageValue.type] === "MAIN"
							? multiShotValues(damageValue).join(" + ")
							: damageValue.value;

					const typeRowName = damageIsSubWeaponDamage(val)
						? `weapons:SUB_${val.subWeaponId}`
						: `analyzer:damage.${val.type}`;

					const comparisonVal = comparisonValues?.[i];

					return (
						<tr key={val.id}>
							<td>
								<div className="stack horizontal xs items-center">
									{damageIsSubWeaponDamage(val) ? (
										<SubWeaponImage subWeaponId={val.subWeaponId} size={12} />
									) : null}{" "}
									{t(typeRowName as any)}{" "}
									{damageIsSubWeaponDamage(val) && val.type === "SPLASH" ? (
										<>({t("analyzer:damage.SPLASH")})</>
									) : null}
								</div>
							</td>
							{showDistanceColumn ? (
								<td>
									{typeof val.distance === "number"
										? val.distance
										: val.distance?.join("-")}
								</td>
							) : null}
							{damageIsSubWeaponDamage(val) ? <td>{val.baseValue}</td> : null}
							{showDamageColumn ? (
								<td>
									{damage(val)}
									{comparisonVal ? `/${damage(comparisonVal)}` : null}{" "}
									{val.shotsToSplat ? (
										<span className={styles.shotsToSplat}>
											{typeof val.secondsToSplat === "number"
												? t("analyzer:damage.toSplatWithTime", {
														count: val.shotsToSplat,
														seconds: val.secondsToSplat,
													})
												: t("analyzer:damage.toSplat", {
														count: val.shotsToSplat,
													})}
										</span>
									) : null}
								</td>
							) : null}
							{showPopovers ? (
								<td className={styles.popoverCell}>
									{renderPopover(val, (val as SubWeaponDamage).subWeaponId) ? (
										<StatChartPopover
											mainWeaponId={0}
											modifiedBy={[]}
											subWeaponId={(val as SubWeaponDamage).subWeaponId}
											title={t(
												`weapons:SUB_${(val as SubWeaponDamage).subWeaponId}`,
											)}
											simple
											valueSuffix={` ${t(
												"analyzer:damageShort",
											).toLowerCase()}`}
										/>
									) : null}
								</td>
							) : null}
						</tr>
					);
				})}
			</tbody>
		</Table>
	);
}

function ConsumptionTable({
	isComparing,
	options,
	subWeaponId,
}: {
	isComparing: boolean;
	options: [
		AnalyzedBuild["stats"]["fullInkTankOptions"],
		AnalyzedBuild["stats"]["fullInkTankOptions"],
	];
	subWeaponId: SubWeaponId;
}) {
	const [options1, options2] = options;

	const { t } = useTranslation(["analyzer", "weapons"]);
	const maxSubsToUse =
		subWeaponId === TORPEDO_ID
			? 1
			: Math.max(...options.flat().map((opt) => opt.subsUsed));
	const types = Array.from(new Set(options1.map((opt) => opt.type)));

	return (
		<>
			<Table>
				<thead>
					<tr>
						<th>{t(`weapons:SUB_${subWeaponId}`)}</th>
						{types.map((type) => (
							<th key={type}>{t(`analyzer:stat.consumption.${type}`)}</th>
						))}
					</tr>
				</thead>
				<tbody>
					{new Array(maxSubsToUse + 1).fill(null).map((_, subsUsed) => {
						const options1ForThisSubsUsed = options1.filter(
							(opt) => opt.subsUsed === subsUsed,
						);
						const options2ForThisSubsUsed = options2.filter(
							(opt) => opt.subsUsed === subsUsed,
						);

						const cells: React.ReactNode[] = [];

						// zips the two arrays into one cell, a missing value shows as a dash
						for (
							let i = 0;
							i <
							Math.max(
								options1ForThisSubsUsed.length,
								options2ForThisSubsUsed.length,
							);
							i++
						) {
							const opt1 = options1ForThisSubsUsed[i];
							const opt2 = options2ForThisSubsUsed[i];

							const contents = () => {
								if (isComparing) {
									return `${opt1?.value ?? "-"}/${opt2?.value ?? "-"}`;
								}

								if (!opt2 || opt1.value !== opt2.value) {
									return `${opt2?.value ?? "-"} ► ${opt1.value}`;
								}

								return opt1.value;
							};

							cells.push(<td key={opt1?.id ?? opt2.id}>{contents()}</td>);
						}

						return (
							<tr key={subsUsed}>
								<td>×{subsUsed}</td>
								{cells}
							</tr>
						);
					})}
				</tbody>
			</Table>
			{subWeaponId === TORPEDO_ID ? (
				<div className={styles.consumptionTableExplanation}>
					{t("analyzer:torpedoExplanation")}
				</div>
			) : null}
		</>
	);
}
