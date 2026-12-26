import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { type ComponentProps, createMemo, For, Show } from "solid-js";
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
import {
	ChartSpline,
	HardDriveDownload,
	SlidersHorizontal,
} from "~/components/icons/lucide";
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
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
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
import type { SendouRouteHandle } from "~/utils/route-handle";
import {
	ANALYZER_URL,
	mainWeaponImageUrl,
	navIconUrl,
	weaponParamsPage,
} from "~/utils/urls";
import { LinkButton, SendouButton } from "../../../components/elements/Button";
import { SendouPopover } from "../../../components/elements/Popover";
import { ogPageImage } from "../../../utils/meta-tags";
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
	DamageType,
	SpecialEffectType,
	Stat,
	SubWeaponDamage,
} from "../analyzer-types";
import { INK_CONSUME_TYPES } from "../analyzer-types";
import * as weaponLandingQueries from "../api/weapon-landing-queries";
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
import styles from "./analyzer.module.css";

export const route = defineFileRoute("/analyzer", {
	preload: () => {
		void weaponLandingQueries.weaponsWithKit();
		void weaponLandingQueries.ownPoolWeaponIds();
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "analyzer", "builds"],
	breadcrumb: () => ({
		imgPath: navIconUrl("analyzer"),
		href: ANALYZER_URL,
		type: "IMAGE",
	}),
};

export default function BuildAnalyzerShell() {
	const isHydrated = useHydrated();
	const [weaponId] = useSearchParam(analyzerSearchParams, "weapon");
	// read here, not in the landing: it comes and goes with the weapon
	const weapons = createMemo(() => weaponLandingQueries.weaponsWithKit());
	const weaponPoolIds = createMemo(() =>
		weaponLandingQueries.ownPoolWeaponIds(),
	);

	useMetaTags(() => ({
		title: "Build Analyzer",
		ogTitle: "Splatoon 3 build analyzer/simulator",
		image: ogPageImage("analyzer"),
		description:
			"Analyze and compare Splatoon 3 builds. Find out what exactly each combination of abilities does.",
	}));

	return (
		<Show when={isHydrated()} fallback={<Placeholder />}>
			<Show
				when={weaponId() !== null}
				fallback={
					<AnalyzerWeaponLanding
						weapons={weapons()}
						weaponPoolIds={weaponPoolIds()}
					/>
				}
			>
				<BuildAnalyzerPage mainWeaponId={weaponId()!} />
			</Show>
		</Show>
	);
}

function AnalyzerWeaponLanding(
	props: Pick<
		ComponentProps<typeof WeaponLanding>,
		"weapons" | "weaponPoolIds"
	>,
) {
	const { t } = useTranslation(["common"]);
	const [params] = useSearchParamsTyped(analyzerSearchParams);

	return (
		<Main bigger>
			<WeaponLanding
				title={t("common:pages.analyzer")}
				backTo="/"
				weapons={props.weapons}
				weaponPoolIds={props.weaponPoolIds}
				weaponHref={(weaponId) =>
					analyzerSearchParams.href(ANALYZER_URL, {
						...params(),
						weapon: weaponId,
						category: null,
					})
				}
				categoryHref={(category) =>
					analyzerSearchParams.href(ANALYZER_URL, { ...params(), category })
				}
				navItem="analyzer"
			/>
		</Main>
	);
}

type StatKey = keyof AnalyzedBuild["stats"];
type StatTuple<T = number> = [Stat<T>, Stat<T>, StatKey];
type StatCardStat = StatTuple | StatTuple<string> | number | string;

/** Reactive fields are getters. */
interface StatCardContext {
	mainWeaponId: MainWeaponId;
	abilityPoints: AbilityPoints;
	abilityPoints2: AbilityPoints;
	isComparing: boolean;
}

interface MainWeaponStat {
	key: string;
	isShown: () => boolean;
	stat: () => StatCardStat;
	title: () => string;
	suffix?: () => string;
	popoverInfo?: () => string | undefined;
}

function BuildAnalyzerPage(props: { mainWeaponId: MainWeaponId }) {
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
	} = useAnalyzeBuild(() => props.mainWeaponId);

	const statKeyToTuple = (key: StatKey) => {
		return [analyzed().stats[key], analyzed2().stats[key], key] as [
			Stat,
			Stat,
			StatKey,
		];
	};

	const objectShredderSelected = () =>
		build()[2][0] === "OS" || build2()[2][0] === "OS";
	const stealthJumpSelected = () =>
		build()[2][0] === "SJ" || build2()[2][0] === "SJ";

	// same for both builds as it only depends on the weapon
	const tenacitySecondsToSpecial = () =>
		analyzed().stats.tenacitySecondsToSpecial ??
		analyzed2().stats.tenacitySecondsToSpecial;

	const isComparing = createMemo(
		() => !buildIsEmpty(build()) && !buildIsEmpty(build2()),
	);
	const context: StatCardContext = {
		get isComparing() {
			return isComparing();
		},
		get mainWeaponId() {
			return props.mainWeaponId;
		},
		get abilityPoints() {
			return abilityPoints();
		},
		get abilityPoints2() {
			return abilityPoints2();
		},
	};

	const mainWeaponStats: MainWeaponStat[] = [
		{
			key: "jumpShotSpread",
			isShown: () =>
				typeof analyzed().stats.shotSpreadAir === "number" ||
				Boolean(analyzed().stats.shotSpreadAir),
			stat: () => {
				const shotSpreadAir = analyzed().stats.shotSpreadAir;
				return typeof shotSpreadAir === "number"
					? shotSpreadAir
					: statKeyToTuple("shotSpreadAir");
			},
			title: () => t("analyzer:stat.jumpShotSpread"),
			suffix: () => "°",
		},
		{
			key: "groundShotSpread",
			isShown: () => typeof analyzed().stats.shotSpreadGround === "number",
			stat: () => analyzed().stats.shotSpreadGround as number,
			title: () => t("analyzer:stat.groundShotSpread"),
			suffix: () => "°",
		},
		// Squeezer
		{
			key: "shotAutofireSpreadAir",
			isShown: () =>
				typeof analyzed().stats.shotAutofireSpreadAir === "number" ||
				Boolean(analyzed().stats.shotAutofireSpreadAir),
			stat: () => {
				const shotAutofireSpreadAir = analyzed().stats.shotAutofireSpreadAir;
				return typeof shotAutofireSpreadAir === "number"
					? shotAutofireSpreadAir
					: statKeyToTuple("shotAutofireSpreadAir");
			},
			title: () => t("analyzer:stat.shotAutofireSpreadAir"),
			suffix: () => "°",
		},
		{
			key: "shotAutofireSpreadGround",
			isShown: () =>
				typeof analyzed().stats.shotAutofireSpreadGround === "number",
			stat: () => analyzed().stats.shotAutofireSpreadGround as number,
			title: () => t("analyzer:stat.shotAutofireSpreadGround"),
			suffix: () => "°",
		},
		...INK_CONSUME_TYPES.map(
			(type): MainWeaponStat => ({
				key: `mainWeaponInkConsumptionPercentage_${type}`,
				isShown: () =>
					Boolean(
						analyzed().stats[`mainWeaponInkConsumptionPercentage_${type}`],
					),
				stat: () =>
					statKeyToTuple(`mainWeaponInkConsumptionPercentage_${type}`),
				title: () =>
					t(`analyzer:stat.mainWeaponInkConsumptionPercentage.${type}`),
				suffix: () => "%",
			}),
		),
		{
			key: "mainWeaponRollSeconds",
			isShown: () => Boolean(analyzed().stats.mainWeaponRollSeconds),
			stat: () => statKeyToTuple("mainWeaponRollSeconds"),
			title: () => t("analyzer:stat.mainWeaponRollSeconds"),
			suffix: () => t("analyzer:suffix.seconds"),
			popoverInfo: () => t("analyzer:stat.mainWeaponRollSeconds.explanation"),
		},
		{
			key: "whiteInkSeconds",
			isShown: () =>
				typeof analyzed().stats.mainWeaponWhiteInkSeconds === "number",
			stat: () => analyzed().stats.mainWeaponWhiteInkSeconds as number,
			title: () => t("analyzer:stat.whiteInk"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
		{
			key: "whiteInkSecondsHorizontalSwing",
			isShown: () =>
				typeof analyzed().stats.mainWeaponWhiteInkSecondsHorizontalSwing ===
				"number",
			stat: () =>
				analyzed().stats.mainWeaponWhiteInkSecondsHorizontalSwing as number,
			title: () => t("analyzer:stat.whiteInk.horizontalSwing"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
		{
			key: "whiteInkSecondsVerticalSwing",
			isShown: () =>
				typeof analyzed().stats.mainWeaponWhiteInkSecondsVerticalSwing ===
				"number",
			stat: () =>
				analyzed().stats.mainWeaponWhiteInkSecondsVerticalSwing as number,
			title: () => t("analyzer:stat.whiteInk.verticalSwing"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
		{
			key: "brellaCanopyHp",
			isShown: () => typeof analyzed().weapon.brellaCanopyHp === "number",
			stat: () => analyzed().weapon.brellaCanopyHp as number,
			title: () => t("analyzer:stat.canopyHp"),
			suffix: () => t("analyzer:suffix.hp"),
		},
		{
			key: "firstRingChargeSeconds",
			isShown: () =>
				typeof analyzed().weapon.firstRingChargeSeconds === "number",
			stat: () => analyzed().weapon.firstRingChargeSeconds as number,
			title: () => t("analyzer:stat.firstRingChargeSeconds"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
		{
			key: "fullChargeSeconds",
			isShown: () => typeof analyzed().weapon.fullChargeSeconds === "number",
			stat: () => analyzed().weapon.fullChargeSeconds as number,
			title: () => t("analyzer:stat.fullChargeSeconds"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
		{
			key: "maxChargeHoldSeconds",
			isShown: () => typeof analyzed().weapon.maxChargeHoldSeconds === "number",
			stat: () => analyzed().weapon.maxChargeHoldSeconds as number,
			title: () => t("analyzer:stat.maxChargeHoldSeconds"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
		{
			key: "firstRingFiringSeconds",
			isShown: () =>
				typeof analyzed().weapon.firstRingFiringSeconds === "number",
			stat: () => analyzed().weapon.firstRingFiringSeconds as number,
			title: () => t("analyzer:stat.firstRingFiringSeconds"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
		{
			key: "fullChargeFiringSeconds",
			isShown: () =>
				typeof analyzed().weapon.fullChargeFiringSeconds === "number",
			stat: () => analyzed().weapon.fullChargeFiringSeconds as number,
			title: () => t("analyzer:stat.fullChargeFiringSeconds"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
		{
			key: "shotsPerSecond",
			isShown: () => typeof analyzed().weapon.shotsPerSecond === "number",
			stat: () => analyzed().weapon.shotsPerSecond as number,
			title: () => t("analyzer:stat.shotsPerSecond"),
			popoverInfo: () =>
				analyzed().weapon.multiShots
					? t("analyzer:stat.shotsPerSecond.burstExplanation")
					: undefined,
		},
		{
			key: "shotsPerSecondSecondaryMode",
			isShown: () =>
				typeof analyzed().weapon.shotsPerSecondSecondaryMode === "number",
			stat: () => analyzed().weapon.shotsPerSecondSecondaryMode as number,
			title: () => t("analyzer:stat.shotsPerSecondSecondaryMode"),
		},
		{
			key: "brellaCanopyRegenHpPerSecond",
			isShown: () =>
				typeof analyzed().weapon.brellaCanopyRegenHpPerSecond === "number",
			stat: () => analyzed().weapon.brellaCanopyRegenHpPerSecond as number,
			title: () => t("analyzer:stat.canopyRegeneration"),
			suffix: () => t("analyzer:suffix.hpPerSecond"),
		},
		{
			key: "brellaCanopyLaunchedDamage",
			isShown: () =>
				typeof analyzed().weapon.brellaCanopyLaunchedDamage === "number",
			stat: () => analyzed().weapon.brellaCanopyLaunchedDamage as number,
			title: () => t("analyzer:stat.canopyLaunchedDamage"),
			suffix: () => t("analyzer:suffix.hp"),
			popoverInfo: () =>
				t("analyzer:stat.canopyLaunchedDamage.explanation", {
					seconds: analyzed().weapon.brellaCanopyLaunchedHitIntervalSeconds,
				}),
		},
		{
			key: "brellaCanopyReturnSeconds",
			isShown: () =>
				typeof analyzed().weapon.brellaCanopyReturnSeconds === "number",
			stat: () => analyzed().weapon.brellaCanopyReturnSeconds as number,
			title: () => t("analyzer:stat.canopyReturn"),
			suffix: () => t("analyzer:suffix.seconds"),
		},
	];
	const mainWeaponStatsByKey = new Map(
		mainWeaponStats.map((mainWeaponStat) => [
			mainWeaponStat.key,
			mainWeaponStat,
		]),
	);
	const visibleMainWeaponStatKeys = createMemo(
		() =>
			mainWeaponStats
				.filter((mainWeaponStat) => mainWeaponStat.isShown())
				.map((mainWeaponStat) => mainWeaponStat.key),
		{ equals: R.isDeepEqual },
	);

	const abilityChunksBuild = () => focusedBuild() ?? build();
	// a primary slot-only ability (e.g. Ninja Squid) or Ability Doubler alone leaves abilityPoints at 0
	const showAbilityChunksRequired = createMemo(() =>
		abilityChunksBuild().some((gear) =>
			gear.some((ability) => !ABILITIES_WITHOUT_CHUNKS.has(ability)),
		),
	);

	const specialWeaponName = () =>
		t(`weapons:SPECIAL_${analyzed().weapon.specialWeaponSplId}`);

	const subWeaponDefenseComparisonDamages = createMemo(() => {
		const damages = analyzed().stats.subWeaponDefenseDamages;
		const damages2 = analyzed2().stats.subWeaponDefenseDamages;

		return damages2.some(
			(dmg, i) => dmg.value !== damages[i].value && dmg.baseValue !== dmg.value,
		)
			? damages2
			: undefined;
	});

	return (
		<Main bigger class="stack md-plus">
			<WeaponHeader mainWeaponId={props.mainWeaponId} />
			<div class={styles.container}>
				<div class={styles.leftColumn}>
					<div class="stack md items-center w-full">
						<div class="w-full">
							<SendouTabs
								selectedKey={`build-${focused() === 3 ? "compare" : focused()}`}
								onSelectionChange={(id) => {
									if (id === "build-1") {
										handleChange({ newFocused: 1 });
									} else if (id === "build-2") {
										handleChange({ newFocused: 2 });
									} else {
										handleChange({ newFocused: 3 });
									}
								}}
								class={styles.subNav}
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
								<Show when={focusedBuild()}>
									{(selectedBuild) =>
										[1, 2].map((buildIndex) => (
											<SendouTabPanel id={`build-${buildIndex}`}>
												<AbilitiesSelector
													selectedAbilities={selectedBuild()}
													onChange={(newBuild) => {
														const firstBuildIsEmpty = build()
															.flat()
															.every((ability) => ability === "UNKNOWN");

														const buildWasEmptied =
															!firstBuildIsEmpty &&
															newBuild
																.flat()
																.every((ability) => ability === "UNKNOWN") &&
															focused() === 1;

														// otherwise build2 would be duplicated
														if (buildWasEmptied) {
															handleChange({
																newBuild: build2(),
																newBuild2: newBuild,
																newFocused: 1,
															});
															return;
														}

														const buildKey =
															focused() === 1 || firstBuildIsEmpty
																? "newBuild"
																: "newBuild2";
														handleChange({
															[buildKey]: newBuild,
															newFocused: firstBuildIsEmpty ? 1 : undefined,
														});
													}}
												/>
											</SendouTabPanel>
										))
									}
								</Show>
								<SendouTabPanel id="build-compare">
									<APCompare
										abilityPoints={abilityPoints()}
										abilityPoints2={abilityPoints2()}
										build={build()}
										build2={build2()}
									/>
								</SendouTabPanel>
							</SendouTabs>
						</div>
						<EffectsSelector
							build={build()}
							build2={build2()}
							ldeIntensity={ldeIntensity()}
							handleLdeIntensityChange={(newLdeIntensity) =>
								handleChange({ newLdeIntensity })
							}
							handleAddEffect={(newEffect) =>
								handleChange({ newEffects: [...allEffects(), newEffect] })
							}
							handleRemoveEffect={(effectToRemove) =>
								handleChange({
									newEffects: allEffects().filter((e) => e !== effectToRemove),
								})
							}
							effects={allEffects()}
						/>
						{showAbilityChunksRequired() ? (
							<AbilityChunksRequired build={abilityChunksBuild()} />
						) : null}
					</div>
				</div>
				<div class="stack md">
					{visibleMainWeaponStatKeys().length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.main")}
							summaryRightContent={
								<div class={styles.weaponInfoBadge}>
									<Image
										path={mainWeaponImageUrl(props.mainWeaponId)}
										width={20}
										height={20}
										alt={t(`weapons:MAIN_${props.mainWeaponId}`)}
									/>
									<span class={styles.weaponInfoBadgeText}>
										{t(`weapons:MAIN_${props.mainWeaponId}`)}
									</span>
								</div>
							}
						>
							<For each={visibleMainWeaponStatKeys()}>
								{(key) => {
									const mainWeaponStat = mainWeaponStatsByKey.get(key)!;

									return (
										<StatCard
											context={context}
											stat={mainWeaponStat.stat()}
											title={mainWeaponStat.title()}
											suffix={mainWeaponStat.suffix?.()}
											popoverInfo={mainWeaponStat.popoverInfo?.()}
										/>
									);
								}}
							</For>
						</StatCategory>
					) : null}

					<StatCategory
						title={t("analyzer:stat.category.sub")}
						summaryRightContent={
							<div class={styles.weaponInfoBadge}>
								<SubWeaponImage
									subWeaponId={analyzed().weapon.subWeaponSplId}
									size={20}
								/>
								{t(`weapons:SUB_${analyzed().weapon.subWeaponSplId}`)}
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
							stat={analyzed().stats.subWeaponWhiteInkSeconds}
							title={t("analyzer:stat.whiteInk")}
							suffix={t("analyzer:suffix.seconds")}
						/>
						{analyzed().stats.subVelocity ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subVelocity")}
								title={t("analyzer:stat.sub.velocity")}
							/>
						) : null}
						{analyzed().stats.subFirstPhaseDuration ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subFirstPhaseDuration")}
								title={t("analyzer:stat.sub.firstPhaseDuration")}
								suffix={t("analyzer:suffix.seconds")}
							/>
						) : null}
						{analyzed().stats.subSecondPhaseDuration ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subSecondPhaseDuration")}
								title={t("analyzer:stat.sub.secondPhaseDuration")}
								suffix={t("analyzer:suffix.seconds")}
							/>
						) : null}
						{analyzed().stats.subMarkingTimeInSeconds ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subMarkingTimeInSeconds")}
								title={t("analyzer:stat.sub.markingTimeInSeconds")}
								suffix={t("analyzer:suffix.seconds")}
							/>
						) : null}
						{analyzed().stats.subMarkingRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subMarkingRadius")}
								title={t("analyzer:stat.sub.markingRadius")}
							/>
						) : null}
						{analyzed().stats.subExplosionRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subExplosionRadius")}
								title={t("analyzer:stat.sub.explosionRadius")}
							/>
						) : null}
						{analyzed().stats.subHp ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("subHp")}
								title={t("analyzer:stat.sub.hp")}
								suffix={t("analyzer:suffix.hp")}
							/>
						) : null}
						{analyzed().stats.subQsjBoost ? (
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
							<div class={styles.weaponInfoBadge}>
								<SpecialWeaponImage
									specialWeaponId={analyzed().weapon.specialWeaponSplId}
									size={20}
								/>
								{specialWeaponName()}
							</div>
						}
						textBelow={
							analyzed().weapon.specialWeaponSplId === BIG_BUBBLER_ID
								? t("analyzer:bigBubblerExplanation", {
										weapon: specialWeaponName(),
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
						<Show when={tenacitySecondsToSpecial()}>
							{(secondsToSpecial) =>
								TENACITY_PLAYER_DEFICITS.map((playerDeficit) => (
									<StatCard
										context={context}
										stat={secondsToSpecial()[playerDeficit]}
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
							}
						</Show>
						{analyzed().stats.specialDurationInSeconds ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialDurationInSeconds")}
								title={t("analyzer:stat.special.duration", {
									weapon: specialWeaponName(),
								})}
								suffix={t("analyzer:suffix.seconds")}
								popoverInfo={
									analyzed().weapon.specialWeaponSplId === INK_STORM_ID
										? t("analyzer:stat.special.duration.inkStormExplanation")
										: analyzed().weapon.specialWeaponSplId === KILLER_WAIL_ID
											? t("analyzer:stat.special.duration.killerWail")
											: undefined
								}
							/>
						) : null}
						{analyzed().stats.specialDamageDistance ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialDamageDistance")}
								title={t("analyzer:stat.special.damageDistance", {
									weapon: specialWeaponName(),
								})}
							/>
						) : null}
						{analyzed().stats.specialPaintRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialPaintRadius")}
								title={t("analyzer:stat.special.paintRadius", {
									weapon: specialWeaponName(),
								})}
							/>
						) : null}
						{analyzed().stats.specialFieldHp ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialFieldHp")}
								title={t("analyzer:stat.special.shieldHp", {
									weapon: specialWeaponName(),
								})}
								suffix={t("analyzer:suffix.hp")}
							/>
						) : null}
						{analyzed().stats.specialDeviceHp ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialDeviceHp")}
								title={t("analyzer:stat.special.deviceHp", {
									weapon: specialWeaponName(),
								})}
								suffix={t("analyzer:suffix.hp")}
							/>
						) : null}
						{analyzed().stats.specialHookInkConsumptionPercentage ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialHookInkConsumptionPercentage")}
								title={t("analyzer:stat.special.inkConsumptionHook", {
									weapon: specialWeaponName(),
								})}
								suffix="%"
							/>
						) : null}
						{analyzed().stats.specialInkConsumptionPerSecondPercentage ? (
							<StatCard
								context={context}
								stat={statKeyToTuple(
									"specialInkConsumptionPerSecondPercentage",
								)}
								title={t("analyzer:stat.special.inkConsumptionPerSecond", {
									weapon: specialWeaponName(),
								})}
								suffix="%"
							/>
						) : null}
						{analyzed().stats.specialReticleRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialReticleRadius")}
								title={t("analyzer:stat.special.reticleRadius", {
									weapon: specialWeaponName(),
								})}
							/>
						) : null}
						{analyzed().stats.specialThrowDistance ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialThrowDistance")}
								title={t("analyzer:stat.special.throwDistance", {
									weapon: specialWeaponName(),
								})}
							/>
						) : null}
						{analyzed().stats.specialMoveSpeed ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialMoveSpeed")}
								title={t("analyzer:stat.special.moveSpeed", {
									weapon: specialWeaponName(),
								})}
							/>
						) : null}
						{analyzed().stats.specialAutoChargeRate ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialAutoChargeRate")}
								title={t("analyzer:stat.special.autoChargeRate", {
									weapon: specialWeaponName(),
								})}
							/>
						) : null}
						{analyzed().stats.specialMaxRadius ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialMaxRadius")}
								title={t("analyzer:stat.special.maxRadius", {
									weapon: specialWeaponName(),
								})}
								popoverInfo={t("analyzer:stat.special.maxRadius.explanation")}
							/>
						) : null}
						{analyzed().stats.specialRadiusRangeMin ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialRadiusRangeMin")}
								title={t("analyzer:stat.special.radiusRangeMin", {
									weapon: specialWeaponName(),
								})}
							/>
						) : null}
						{analyzed().stats.specialRadiusRangeMax ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialRadiusRangeMax")}
								title={t("analyzer:stat.special.radiusRangeMax", {
									weapon: specialWeaponName(),
								})}
							/>
						) : null}
						{analyzed().stats.specialPowerUpDuration ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("specialPowerUpDuration")}
								title={t("analyzer:stat.special.powerUpDuration", {
									weapon: specialWeaponName(),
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

					{analyzed().stats.subWeaponDefenseDamages.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.subWeaponDefenseDamages")}
							containerClassName={styles.tableContainer}
							textBelow={t("analyzer:damageSubDefExplanation")}
						>
							{(["SRU"] as const).some(
								(ability) => (abilityPoints().get(ability) ?? 0) > 0,
							) ? (
								<div class={styles.statCardHighlighted} />
							) : null}
							<DamageTable
								showPopovers
								values={analyzed().stats.subWeaponDefenseDamages}
								comparisonValues={subWeaponDefenseComparisonDamages()}
							/>
						</StatCategory>
					) : null}

					{analyzed().stats.damages.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.damage")}
							containerClassName={styles.tableContainer}
							textBelow={
								analyzed().stats.damages.some(
									(damage) => typeof damage.secondsToSplat === "number",
								)
									? t("analyzer:damage.toSplatTimeExplanation")
									: undefined
							}
						>
							<DamageTable
								values={analyzed().stats.damages}
								multiShots={analyzed().weapon.multiShots}
							/>
						</StatCategory>
					) : null}

					{analyzed().stats.specialWeaponDamages.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.special.damage", {
								specialWeapon: specialWeaponName(),
							})}
							containerClassName={styles.tableContainer}
							isHighlighted={
								analyzed().stats.specialDamageDistance
									? analyzed().stats.specialDamageDistance!.value !==
										analyzed().stats.specialDamageDistance!.baseValue
									: false
							}
						>
							<DamageTable values={analyzed().stats.specialWeaponDamages} />
						</StatCategory>
					) : null}

					{analyzed().stats.fullInkTankOptions.length > 0 ? (
						<StatCategory
							title={t("analyzer:stat.category.actionsPerInkTank")}
							containerClassName={styles.tableContainer}
						>
							{(["ISM", "ISS"] as const).some(
								(ability) => (abilityPoints().get(ability) ?? 0) > 0,
							) ? (
								<div class={styles.statCardHighlighted} />
							) : null}
							<ConsumptionTable
								isComparing={isComparing()}
								options={[
									analyzed().stats.fullInkTankOptions,
									analyzed2().stats.fullInkTankOptions,
								]}
								subWeaponId={analyzed().weapon.subWeaponSplId}
							/>
							<div class="mt-4 flex justify-end">
								<PerInkTankGrid weaponSplId={props.mainWeaponId} />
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
							stat={t(
								`analyzer:attribute.weight.${analyzed().weapon.speedType}`,
							)}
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
						{analyzed().stats.shootingRunSpeed ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("shootingRunSpeed")}
								title={t("analyzer:stat.shootingRunSpeed")}
							/>
						) : null}
						{analyzed().stats.shootingRunSpeedCharging ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("shootingRunSpeedCharging")}
								title={t("analyzer:stat.shootingRunSpeedCharging")}
							/>
						) : null}
						{analyzed().stats.shootingRunSpeedFullCharge ? (
							<StatCard
								context={context}
								stat={statKeyToTuple("shootingRunSpeedFullCharge")}
								title={t("analyzer:stat.shootingRunSpeedFullCharge")}
							/>
						) : null}
						{analyzed().stats.shootingRunSpeedSecondaryMode ? (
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
								stealthJumpSelected()
									? t("analyzer:stat.superJumpTimeTotal.stealthJumpExplanation")
									: undefined
							}
						/>
					</StatCategory>
					{objectShredderSelected() ? (
						<a
							class={styles.noticeableLink}
							href={objectDamageCalculatorPage(props.mainWeaponId)}
						>
							<Image
								path={navIconUrl("object-damage-calculator")}
								width={24}
								height={24}
								alt=""
								containerClassName={styles.noticeableLinkIcon}
							/>
							{t("analyzer:objCalcAd")}
						</a>
					) : null}
					<Show when={!buildIsEmpty(abilityChunksBuild())}>
						<div class={styles.buildActions}>
							<Show when={focusedBuild() ? user() : undefined}>
								{(loggedInUser) => (
									<a
										class={styles.noticeableLink}
										href={userNewBuildPage(loggedInUser(), {
											weapon: props.mainWeaponId,
											build: focusedBuild()!,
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
									</a>
								)}
							</Show>
							<BuildExport
								mainWeaponId={props.mainWeaponId}
								build={abilityChunksBuild()}
							/>
						</div>
					</Show>
					<div class="stack horizontal justify-between items-center w-full">
						<LinkButton
							to={weaponParamsPage(
								weaponToSelectedWeapon(props.mainWeaponId, t).paramsSlug,
							)}
							variant="minimal"
							size="small"
							icon={<SlidersHorizontal />}
						>
							{t("analyzer:rawParameters")}
						</LinkButton>
						<div class={styles.patch}>
							{t("analyzer:patch")} {CURRENT_PATCH}
						</div>
					</div>
				</div>
			</div>
		</Main>
	);
}

function WeaponHeader(props: { mainWeaponId: MainWeaponId }) {
	const { t } = useTranslation(["analyzer", "weapons", "common"]);
	const [params] = useSearchParamsTyped(analyzerSearchParams);

	return (
		<PageHeader
			image={
				<CircleBackdrop>
					<WeaponImage
						weaponSplId={props.mainWeaponId}
						variant="build"
						size={36}
					/>
				</CircleBackdrop>
			}
			title={t(`weapons:MAIN_${props.mainWeaponId}`)}
			subtitle={
				<>
					<Image path={navIconUrl("analyzer")} size={16} alt="" />
					{t("common:pages.analyzer")}
				</>
			}
			back={
				<BackLink
					to={analyzerSearchParams.href(ANALYZER_URL, {
						...params(),
						weapon: null,
						category: weaponIdToCategory(props.mainWeaponId),
					})}
					state={JSON.stringify({
						focusSearch: true,
					} satisfies WeaponLandingState)}
				/>
			}
		/>
	);
}

function BuildExport(props: {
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
				abilities: props.build,
				weapons: [{ weaponSplId: props.mainWeaponId, isTop500: 0 }],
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
	statKey?: StatKey;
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
					class={props.triggerClassName}
				/>
			}
		>
			<h2 class="text-center text-lg">{props.title}</h2>
			<StatChart {...props} />
		</SendouPopover>
	);
}

function StatChart(props: StatChartProps) {
	const { t } = useTranslation(["analyzer"]);

	const series = createMemo(() => {
		const result = props.statKey
			? statKeyGraphSeries({
					stackableAbility: props.modifiedBy.find(isStackableAbility)!,
					mainOnlyAbility: props.modifiedBy.find(isMainOnlyAbility),
					statKey: props.statKey,
					mainWeaponId: props.mainWeaponId,
				})
			: typeof props.subWeaponId === "number"
				? subDefenseGraphSeries({
						subWeaponId: props.subWeaponId,
						distanceLabel: t("analyzer:damage.header.distance"),
					})
				: [];

		// prevent crash but this should not happen
		if (result.length === 0) {
			logger.error("no chart series");
		}

		return result;
	});

	return (
		<Show when={series().length > 0}>
			<LineChart
				series={series()}
				xAxis={{ type: "number", suffix: t("analyzer:abilityPoints.short") }}
				formatValue={(value) => `${value}${props.valueSuffix ?? ""}`}
				highlight={props.highlight}
				interactive
				class={styles.statChart}
				ariaLabel={props.title}
			/>
		</Show>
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
	statKey: StatKey;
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
				<div class="stack horizontal">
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

const AP_COMPARE_ABILITIES = [...abilitiesShort, "UNKNOWN"] as const;

function APCompare(props: {
	abilityPoints: AbilityPoints;
	abilityPoints2: AbilityPoints;
	build: BuildAbilitiesTupleWithUnknown;
	build2: BuildAbilitiesTupleWithUnknown;
}) {
	const { t } = useTranslation(["analyzer"]);

	const buildMains = createMemo(() =>
		props.build
			.flat()
			.filter(
				(ability) => !isStackableAbility(ability) && ability !== "UNKNOWN",
			),
	);
	const build2Mains = createMemo(() =>
		props.build2
			.flat()
			.filter(
				(ability) => !isStackableAbility(ability) && ability !== "UNKNOWN",
			),
	);

	const hasAtLeastOneMainOnlyAbility = () =>
		buildMains().length > 0 || build2Mains().length > 0;

	const abilitiesWithPoints = createMemo(
		() =>
			AP_COMPARE_ABILITIES.filter(
				(ability) =>
					(props.abilityPoints.get(ability) ?? 0) > 0 ||
					(props.abilityPoints2.get(ability) ?? 0) > 0,
			),
		{ equals: R.isDeepEqual },
	);

	return (
		<div class={styles.apCompare}>
			{hasAtLeastOneMainOnlyAbility() ? (
				<>
					<div class={styles.apCompareMains}>
						<For each={buildMains()}>
							{(ability) => <Ability ability={ability} size="TINY" />}
						</For>
					</div>
					<div />
					<div class={styles.apCompareMains}>
						<For each={build2Mains()}>
							{(ability) => <Ability ability={ability} size="TINY" />}
						</For>
					</div>
				</>
			) : null}
			<For each={abilitiesWithPoints()}>
				{(ability) => {
					const ap = () => props.abilityPoints.get(ability) ?? 0;
					const ap2 = () => props.abilityPoints2.get(ability) ?? 0;

					return (
						<>
							<div
								class={["justify-self-end", { invisible: !ap() }]}
								data-testid="ap-compare-1"
							>
								{ap()}
								{t("analyzer:abilityPoints.short")}
							</div>
							<div
								class={[
									styles.apCompareBar,
									"justify-self-end",
									{ [styles.better]: ap() >= ap2() },
								]}
								style={{ width: `${ap()}px` }}
							/>
							<Ability ability={ability} size="TINY" />
							<div
								class={[
									styles.apCompareBar,
									{ [styles.better]: ap() <= ap2() },
								]}
								style={{ width: `${ap2()}px` }}
							/>
							<div class={ap2() ? "" : "invisible"} data-testid="ap-compare-2">
								{ap2()}
								{t("analyzer:abilityPoints.short")}
							</div>
						</>
					);
				}}
			</For>
		</div>
	);
}

function EffectsSelector(props: {
	build: BuildAbilitiesTupleWithUnknown;
	build2: BuildAbilitiesTupleWithUnknown;
	effects: Array<SpecialEffectType>;
	ldeIntensity: number;
	handleLdeIntensityChange: (newLdeIntensity: number) => void;
	handleAddEffect: (effect: SpecialEffectType) => void;
	handleRemoveEffect: (effect: SpecialEffectType) => void;
}) {
	const { t } = useTranslation(["weapons", "game-misc"]);
	const effectsToShow = createMemo(
		() =>
			SPECIAL_EFFECTS.filter(
				(effect) =>
					!isAbility(effect.type) ||
					props.build.flat().includes(effect.type) ||
					props.build2.flat().includes(effect.type),
			).reverse(), // reverse to show Tacticooler first as it always shows
	);

	const effectLabel = (effect: SpecialEffectType) => {
		if (isAbility(effect)) return t(`game-misc:ABILITY_${effect}`);
		if (effect === "AURA") return "Aura";

		return t("weapons:SPECIAL_15");
	};

	return (
		<div class={styles.effectsSelector}>
			<For each={effectsToShow()}>
				{(effect) => (
					<>
						<div>
							{isAbility(effect.type) ? (
								<Ability ability={effect.type} size="SUB" />
							) : effect.type === "AURA" ? (
								<span class="text-xs font-bold">AURA</span>
							) : (
								<SpecialWeaponImage specialWeaponId={15} size={32} />
							)}
						</div>
						<div>
							{effect.type === "LDE" ? (
								<LdeIntensitySelect
									ldeIntensity={props.ldeIntensity}
									onChange={props.handleLdeIntensityChange}
								/>
							) : (
								<SendouSwitch
									size="large"
									aria-label={effectLabel(effect.type)}
									isSelected={props.effects.includes(effect.type)}
									onChange={(isSelected) =>
										isSelected
											? props.handleAddEffect(effect.type)
											: props.handleRemoveEffect(effect.type)
									}
								/>
							)}
						</div>
					</>
				)}
			</For>
		</div>
	);
}

function LdeIntensitySelect(props: {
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
			selectedKey={props.ldeIntensity}
			onSelectionChange={(intensity) => props.onChange(Number(intensity))}
			aria-label="Last-Ditch Effort intensity"
			class={styles.ldeIntensitySelect}
		>
			{R.times(LDE_CLOCK_INTENSITY + 1, (intensity) => (
				<SendouSelectItem id={intensity}>
					{intensityLabel(intensity)}
				</SendouSelectItem>
			))}
		</SendouSelect>
	);
}

function AbilityChunksRequired(props: {
	build: BuildAbilitiesTupleWithUnknown;
}) {
	const { t } = useTranslation("analyzer");
	const abilityChunksMapAsArray = createMemo(() =>
		getAbilityChunksMapAsArray(props.build),
	);

	return (
		<details class="w-full">
			<summary class={styles.apSummary}>{t("abilityChunks")}</summary>
			<div class="stack sm horizontal flex-wrap mt-4">
				<For
					each={abilityChunksMapAsArray()}
					keyed={([mainAbilityName]) => mainAbilityName}
				>
					{(a) => (
						<div class="stack items-center">
							<Ability ability={a()[0]} size="TINY" />
							<div class={styles.apText}>{a()[1]}</div>
						</div>
					)}
				</For>
			</div>
		</details>
	);
}

function StatCategory(props: {
	title: string;
	children: JSX.Element;
	containerClassName?: string;
	textBelow?: string;
	summaryRightContent?: JSX.Element;
	testId?: string;
	isHighlighted?: boolean;
}) {
	return (
		<details class={styles.details}>
			<summary
				class={[
					styles.summary,
					{ [styles.summaryHighlighted]: props.isHighlighted },
				]}
				data-testid={props.testId}
			>
				{props.title}
				{props.summaryRightContent}
			</summary>
			<div class={props.containerClassName ?? styles.statCollection}>
				{props.children}
			</div>
			{props.textBelow ? (
				<div class={styles.statCategoryExplanation}>{props.textBelow}</div>
			) : null}
		</details>
	);
}

function StatCard(props: {
	title: string;
	stat: StatCardStat;
	suffix?: string;
	popoverInfo?: string;
	testId?: string;
	/** Ability the stat is tied to, shown for stats that have a static value */
	staticValueAbility?: AbilityType;
	context: StatCardContext;
}) {
	const { t } = useTranslation("analyzer");

	// stats are analyzed anew on every change, comparing values keeps an unaffected card as it is
	const stat = createMemo(() => props.stat, { equals: isSameStatCardStat });
	const statTuple = () => {
		const value = stat();
		return typeof value === "number" || typeof value === "string"
			? undefined
			: value;
	};
	const isStaticValue = () => statTuple() === undefined;
	const baseValue = () => {
		const value = stat();
		return typeof value === "number" || typeof value === "string"
			? value
			: value[0].baseValue;
	};

	const showBuildValue = createMemo(() => {
		const tuple = statTuple();
		if (!tuple) return false;
		if (props.context.isComparing) return true;

		// baseValue === value can happen with Ninja Squid + stacked swim speed; still show the build value
		return [tuple[0].modifiedBy].flat().some((ability) => {
			const hasStackable = (props.context.abilityPoints.get(ability) ?? 0) > 0;
			const hasEffect = tuple[0].baseValue !== tuple[0].value;

			return hasEffect || hasStackable;
		});
	});

	const showComparison = () => props.context.isComparing && !isStaticValue();

	const isHighlighted = () => {
		const tuple = statTuple();
		if (!showComparison() || !tuple) return showBuildValue();

		return (
			tuple[0].value !== tuple[0].baseValue ||
			tuple[1].value !== tuple[1].baseValue
		);
	};

	const modifiedBy = () => {
		const tuple = statTuple();
		return tuple ? [tuple[0].modifiedBy].flat() : [];
	};

	const highlight = () => {
		const tuple = statTuple();
		const stackableAbility = modifiedBy().find(isStackableAbility);
		if (!tuple || !stackableAbility || !showBuildValue()) return undefined;

		const builds = [
			[props.context.abilityPoints, tuple[0].value],
			...(props.context.isComparing
				? ([[props.context.abilityPoints2, tuple[1].value]] as const)
				: []),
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
	};

	return (
		<div
			class={[
				styles.statCard,
				{ [styles.statCardHighlighted]: isHighlighted() },
			]}
			data-testid={props.testId}
		>
			<div class={styles.statCardTitleAndValueContainer}>
				<h2 class={styles.statCardTitle}>
					{props.title}{" "}
					{props.popoverInfo ? (
						<SendouPopover
							trigger={
								<SendouButton class={styles.statCardPopoverTrigger}>
									?
								</SendouButton>
							}
						>
							{props.popoverInfo}
						</SendouPopover>
					) : null}
				</h2>
				<div class={styles.statCardValues}>
					<div class={styles.statCardValue}>
						<h4 class={styles.statCardValueTitle}>
							{typeof stat() === "number"
								? t("value")
								: showComparison()
									? t("build1")
									: t("base")}
						</h4>{" "}
						<div
							class={styles.statCardValueNumber}
							data-testid={props.testId ? `${props.testId}-base` : undefined}
						>
							{showComparison() ? statTuple()?.[0].value : baseValue()}
							{props.suffix}
						</div>
					</div>
					{showBuildValue() ? (
						<div class={styles.statCardValue}>
							<h4
								class={styles.statCardValueTitle}
								data-testid={
									props.testId ? `${props.testId}-build-title` : undefined
								}
							>
								{showComparison() ? t("build2") : t("build")}
							</h4>{" "}
							<div class={styles.statCardValueNumber}>
								{statTuple()?.[showComparison() ? 1 : 0].value}
								{props.suffix}
							</div>
						</div>
					) : null}
				</div>
			</div>
			{/* always render this so it reserves space */}
			<div class={styles.statCardAbilityContainer}>
				<Show
					when={statTuple()}
					fallback={
						props.staticValueAbility ? (
							<ModifiedByAbilities abilities={props.staticValueAbility} />
						) : null
					}
				>
					{(tuple) => (
						<>
							<ModifiedByAbilities abilities={tuple()[0].modifiedBy} />
							<StatChartPopover
								statKey={tuple()[2]}
								modifiedBy={modifiedBy()}
								title={props.title}
								valueSuffix={props.suffix}
								mainWeaponId={props.context.mainWeaponId}
								highlight={highlight()}
								triggerClassName={styles.statCardAction}
								simple
							/>
						</>
					)}
				</Show>
			</div>
		</div>
	);
}

function ModifiedByAbilities(props: { abilities: Stat["modifiedBy"] }) {
	const abilitiesArray = () =>
		Array.isArray(props.abilities) ? props.abilities : [props.abilities];

	return (
		<div class="stack horizontal sm items-center justify-center">
			<For each={abilitiesArray()}>
				{(ability) => <Ability ability={ability} size="SUBTINY" />}
			</For>
		</div>
	);
}

type DamageRow =
	| AnalyzedBuild["stats"]["damages"][number]
	| AnalyzedBuild["stats"]["subWeaponDefenseDamages"][number];

function DamageTable(props: {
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

	const showDistanceColumn = () => props.values.some((val) => val.distance);

	const firstRow = () => {
		const row = props.values.at(0);
		invariant(row, "no damage rows found");
		return row;
	};

	const showDamageColumn = () =>
		!damageIsSubWeaponDamage(firstRow()) ||
		// essentially checking that we are using some sub resistance up
		props.values.some((val) => val.value !== (val as any).baseValue);

	// the first shown row under 100 damage of each sub weapon gets the chart
	const popoverRowIndexes = createMemo(() => {
		const result = new Set<number>();
		const subWeaponIds = new Set<SubWeaponId>();
		for (const [i, val] of (props.values as DamageRow[]).entries()) {
			if (val.type.startsWith("DIRECT_SECONDARY")) continue;
			if (val.value >= 100) continue;

			const subWeaponId = (val as SubWeaponDamage).subWeaponId;
			if (subWeaponIds.has(subWeaponId)) continue;

			subWeaponIds.add(subWeaponId);
			result.add(i);
		}

		return result;
	});

	const multiShotValues = (
		damage: AnalyzedBuild["stats"]["damages"][number],
	) => {
		// initially only Dread Wringer
		const isAsymmetric = props.values.some(
			(value) => value.type === "DIRECT_SECONDARY_MIN",
		);

		if (!isAsymmetric) return new Array(props.multiShots).fill(damage.value);

		const otherKey: DamageType =
			damage.type === "DIRECT_MAX"
				? "DIRECT_SECONDARY_MAX"
				: "DIRECT_SECONDARY_MIN";

		const secondaryDamage = props.values.find(
			(value) => value.type === otherKey,
		);
		invariant(secondaryDamage, "secondary damage not found");

		return [damage.value, secondaryDamage.value];
	};

	const damageText = (
		damageValue: AnalyzedBuild["stats"]["damages"][number],
	) =>
		props.multiShots && damageTypeToWeaponType[damageValue.type] === "MAIN"
			? multiShotValues(damageValue).join(" + ")
			: damageValue.value;

	return (
		<Table>
			<thead>
				<tr>
					<th>{t("analyzer:damage.header.type")}</th>
					{showDistanceColumn() ? (
						<th>{t("analyzer:damage.header.distance")}</th>
					) : null}
					{damageIsSubWeaponDamage(firstRow()) ? (
						<th>
							{props.comparisonValues
								? t("analyzer:damage.header.baseDamage.short")
								: t("analyzer:damage.header.baseDamage")}
						</th>
					) : null}
					{showDamageColumn() ? (
						<th>{t("analyzer:damage.header.damage")}</th>
					) : null}
					{props.showPopovers ? <th /> : null}
				</tr>
			</thead>
			<tbody>
				{/* rows are analyzed anew with fresh ids on every change, kept by position */}
				<For each={props.values as DamageRow[]} keyed={false}>
					{(val, i) => (
						<Show when={!val().type.startsWith("DIRECT_SECONDARY")}>
							<DamageTableRow
								val={val()}
								comparisonVal={props.comparisonValues?.[i]}
								damageText={damageText}
								showDistanceColumn={showDistanceColumn()}
								showDamageColumn={showDamageColumn()}
								showPopover={
									props.showPopovers ? popoverRowIndexes().has(i) : undefined
								}
							/>
						</Show>
					)}
				</For>
			</tbody>
		</Table>
	);
}

function DamageTableRow(props: {
	val: DamageRow;
	comparisonVal?: DamageRow;
	damageText: (damageValue: DamageRow) => number | string;
	showDistanceColumn: boolean;
	showDamageColumn: boolean;
	/** `undefined` when the table has no popover column. */
	showPopover?: boolean;
}) {
	const { t } = useTranslation(["weapons", "analyzer"]);

	const typeRowName = () =>
		damageIsSubWeaponDamage(props.val)
			? `weapons:SUB_${props.val.subWeaponId}`
			: `analyzer:damage.${props.val.type}`;
	const subWeaponId = () => (props.val as SubWeaponDamage).subWeaponId;

	return (
		<tr>
			<td>
				<div class="stack horizontal xs items-center">
					{damageIsSubWeaponDamage(props.val) ? (
						<SubWeaponImage subWeaponId={props.val.subWeaponId} size={12} />
					) : null}{" "}
					{t(typeRowName() as any)}{" "}
					{damageIsSubWeaponDamage(props.val) && props.val.type === "SPLASH" ? (
						<>({t("analyzer:damage.SPLASH")})</>
					) : null}
				</div>
			</td>
			{props.showDistanceColumn ? (
				<td>
					{typeof props.val.distance === "number"
						? props.val.distance
						: props.val.distance?.join("-")}
				</td>
			) : null}
			{damageIsSubWeaponDamage(props.val) ? (
				<td>{props.val.baseValue}</td>
			) : null}
			{props.showDamageColumn ? (
				<td>
					{props.damageText(props.val)}
					{props.comparisonVal
						? `/${props.damageText(props.comparisonVal)}`
						: null}{" "}
					{props.val.shotsToSplat ? (
						<span class={styles.shotsToSplat}>
							{typeof props.val.secondsToSplat === "number"
								? t("analyzer:damage.toSplatWithTime", {
										count: props.val.shotsToSplat,
										seconds: props.val.secondsToSplat,
									})
								: t("analyzer:damage.toSplat", {
										count: props.val.shotsToSplat,
									})}
						</span>
					) : null}
				</td>
			) : null}
			{props.showPopover !== undefined ? (
				<td class={styles.popoverCell}>
					{props.showPopover ? (
						<StatChartPopover
							mainWeaponId={0}
							modifiedBy={[]}
							subWeaponId={subWeaponId()}
							title={t(`weapons:SUB_${subWeaponId()}`)}
							simple
							valueSuffix={` ${t("analyzer:damageShort").toLowerCase()}`}
						/>
					) : null}
				</td>
			) : null}
		</tr>
	);
}

function ConsumptionTable(props: {
	isComparing: boolean;
	options: [
		AnalyzedBuild["stats"]["fullInkTankOptions"],
		AnalyzedBuild["stats"]["fullInkTankOptions"],
	];
	subWeaponId: SubWeaponId;
}) {
	const { t } = useTranslation(["analyzer", "weapons"]);

	const options = createMemo(() => props.options);
	const maxSubsToUse = () =>
		props.subWeaponId === TORPEDO_ID
			? 1
			: Math.max(
					...options()
						.flat()
						.map((opt) => opt.subsUsed),
				);
	const types = createMemo(
		() => Array.from(new Set(options()[0].map((opt) => opt.type))),
		{ equals: R.isDeepEqual },
	);
	const subsUsedRows = createMemo(() => R.range(0, maxSubsToUse() + 1), {
		equals: R.isDeepEqual,
	});

	const rowCells = (subsUsed: number) => {
		const [options1, options2] = options();
		const options1ForThisSubsUsed = options1.filter(
			(opt) => opt.subsUsed === subsUsed,
		);
		const options2ForThisSubsUsed = options2.filter(
			(opt) => opt.subsUsed === subsUsed,
		);

		const cells: Array<string | number> = [];

		// zips the two arrays into one cell, a missing value shows as a dash
		for (
			let i = 0;
			i <
			Math.max(options1ForThisSubsUsed.length, options2ForThisSubsUsed.length);
			i++
		) {
			const opt1 = options1ForThisSubsUsed[i];
			const opt2 = options2ForThisSubsUsed[i];

			const contents = () => {
				if (props.isComparing) {
					return `${opt1?.value ?? "-"}/${opt2?.value ?? "-"}`;
				}

				if (!opt2 || opt1.value !== opt2.value) {
					return `${opt2?.value ?? "-"} ► ${opt1.value}`;
				}

				return opt1.value;
			};

			cells.push(contents());
		}

		return cells;
	};

	return (
		<>
			<Table>
				<thead>
					<tr>
						<th>{t(`weapons:SUB_${props.subWeaponId}`)}</th>
						<For each={types()}>
							{(type) => <th>{t(`analyzer:stat.consumption.${type}`)}</th>}
						</For>
					</tr>
				</thead>
				<tbody>
					<For each={subsUsedRows()}>
						{(subsUsed) => (
							<tr>
								<td>×{subsUsed}</td>
								{/* cells are made anew on every change, kept by position */}
								<For each={rowCells(subsUsed)} keyed={false}>
									{(contents) => <td>{contents()}</td>}
								</For>
							</tr>
						)}
					</For>
				</tbody>
			</Table>
			{props.subWeaponId === TORPEDO_ID ? (
				<div class={styles.consumptionTableExplanation}>
					{t("analyzer:torpedoExplanation")}
				</div>
			) : null}
		</>
	);
}

function isSameStatCardStat(a: StatCardStat, b: StatCardStat) {
	if (typeof a !== "object" || typeof b !== "object") return a === b;

	return a[2] === b[2] && isSameStat(a[0], b[0]) && isSameStat(a[1], b[1]);
}

function isSameStat(
	a: Stat<number | string> | undefined,
	b: Stat<number | string> | undefined,
) {
	if (!a || !b) return a === b;

	return (
		a.value === b.value &&
		a.baseValue === b.baseValue &&
		R.isDeepEqual(a.modifiedBy, b.modifiedBy)
	);
}
