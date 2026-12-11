// twin-of: CompGraphic.tsx@6b8a11cafe5c
import type { JSX } from "@solidjs/web";
import { createMemo, For } from "solid-js";
import {
	Image,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import type { RangeVariantKey } from "~/features/build-analyzer/analyzer-types";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import {
	LETHAL_DAMAGE,
	SPECIAL_WEAPON_CATEGORIES,
	SUB_WEAPON_CATEGORIES,
} from "~/features/comp-analyzer/comp-analyzer-constants";
import type {
	DamageCombo,
	DamageSegment,
} from "~/features/comp-analyzer/comp-analyzer-types";
import * as SpecialWeaponRange from "~/features/comp-analyzer/core/SpecialWeaponRange";
import * as WeaponRange from "~/features/comp-analyzer/core/WeaponRange";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { COMP_ANALYZER_URL, navIconUrl } from "~/utils/urls";
import styles from "./CompGraphic.module.css";
import {
	GraphicContainer,
	GraphicFooter,
	GraphicHeader,
	GraphicSectionDivider,
	GraphicSiteUrl,
	GraphicTitle,
} from "./Graphic";

const COMP_GRAPHIC_WIDTH = 600;
const MAX_COMBOS = 5;
/** Same scale as the analyzer's trajectory chart */
const RANGE_CHART_MAX = 32;

export function CompGraphic(props: {
	weaponIds: MainWeaponId[];
	/** Without a title the whole header is left out */
	title?: string;
	/** Damage combos in the order the analyzer shows them, only the top ones get rendered */
	combos: DamageCombo[];
	showRanges?: boolean;
	showCombos?: boolean;
	/** Ways of shooting each weapon drawn in the range chart, its default when none */
	enabledVariantKeys?: (weaponId: MainWeaponId) => RangeVariantKey[];
	/** Weapons left out of the range chart */
	hiddenRangeWeaponIds?: MainWeaponId[];
	showSpecialRanges?: boolean;
}) {
	const { t } = useTranslation(["analyzer"]);

	const weaponsWithRange = createMemo(() =>
		WeaponRange.ofWeapons(props.weaponIds, props.enabledVariantKeys).filter(
			(weapon) => !(props.hiddenRangeWeaponIds ?? []).includes(weapon.weaponId),
		),
	);
	const specialRanges = createMemo(() =>
		(props.showSpecialRanges ?? false)
			? SpecialWeaponRange.ofWeapons(props.weaponIds)
			: [],
	);
	const topCombos = () => props.combos.slice(0, MAX_COMBOS);

	return (
		<GraphicContainer width={COMP_GRAPHIC_WIDTH}>
			{props.title ? (
				<GraphicHeader
					leading={
						<Image path={navIconUrl("comp-analyzer")} alt="" size={44} />
					}
					titleRow={<GraphicTitle>{props.title}</GraphicTitle>}
					subtitle={
						<div class={styles.subtitle}>
							{t("analyzer:comp.graphicSubtitle")}
						</div>
					}
				/>
			) : null}
			<div class={styles.weaponsList}>
				<For each={props.weaponIds} keyed={false}>
					{(weaponId, slot) => <WeaponRow weaponId={weaponId()} slot={slot} />}
				</For>
			</div>
			{(props.showRanges ?? true) &&
			weaponsWithRange().length + specialRanges().length > 0 ? (
				<>
					<GraphicSectionDivider>
						{t("analyzer:comp.weaponRanges")}
					</GraphicSectionDivider>
					<RangeChart
						weapons={weaponsWithRange()}
						specialRanges={specialRanges()}
					/>
				</>
			) : null}
			{(props.showCombos ?? true) && topCombos().length > 0 ? (
				<>
					<GraphicSectionDivider>
						{t("analyzer:comp.damageCombos")}
					</GraphicSectionDivider>
					<div class={styles.combosList}>
						<For each={topCombos()} keyed={false}>
							{(combo) => <ComboRow combo={combo()} />}
						</For>
					</div>
				</>
			) : null}
			<GraphicFooter>
				<GraphicSiteUrl path={COMP_ANALYZER_URL} />
			</GraphicFooter>
		</GraphicContainer>
	);
}

function WeaponRow(props: { weaponId: MainWeaponId; slot: number }) {
	const { t } = useTranslation(["weapons", "analyzer"]);

	const params = () => mainWeaponParams(props.weaponId);

	return (
		<div class={[styles.weaponRow, styles.slot]} data-slot={props.slot}>
			<div class={styles.weaponBadge}>
				<WeaponImage weaponSplId={props.weaponId} variant="badge" size={44} />
			</div>
			<div class={styles.weaponInfo}>
				<div class={[styles.weaponName, "truncate"]}>
					{t(`weapons:MAIN_${props.weaponId}`)}
				</div>
				<div class={styles.kit}>
					<KitRole
						image={
							<SubWeaponImage subWeaponId={params().subWeaponId} size={20} />
						}
						label={t(
							`analyzer:comp.subCategory.${SUB_WEAPON_CATEGORIES[params().subWeaponId]}`,
						)}
					/>
					<KitRole
						image={
							<SpecialWeaponImage
								specialWeaponId={params().specialWeaponId}
								size={20}
							/>
						}
						label={t(
							`analyzer:comp.specialCategory.${SPECIAL_WEAPON_CATEGORIES[params().specialWeaponId]}`,
						)}
					/>
				</div>
			</div>
		</div>
	);
}

/** A `span` so the export does not freeze it to its content width */
function KitRole(props: { image: JSX.Element; label: string }) {
	return (
		<span class={styles.kitRole}>
			{props.image}
			{props.label}
		</span>
	);
}

function RangeChart(props: {
	weapons: WeaponRange.WeaponWithRange[];
	specialRanges: SpecialWeaponRange.CompSpecialWithRange[];
}) {
	const { t } = useTranslation(["analyzer"]);

	const variantRows = createMemo(() =>
		props.weapons.flatMap((weapon) =>
			weapon.variants.map((variant, index) => ({
				key: `${weapon.weaponId}-${weapon.slot}-${variant.key}`,
				weapon,
				variant,
				index,
			})),
		),
	);

	return (
		<div class={styles.rangeChart}>
			<For each={variantRows()} keyed={(row) => row.key}>
				{(row) => (
					<div class={styles.rangeRow}>
						{row().index === 0 ? (
							<WeaponImage
								weaponSplId={row().weapon.weaponId}
								variant="build"
								size={28}
							/>
						) : (
							<div class={styles.rangeIconSpacer} />
						)}
						<RangeTrack
							slot={row().weapon.slot}
							range={row().variant.range}
							blastRadius={row().variant.blastRadius}
							shorterReach={WeaponRange.shorterReach(row().weapon) ?? undefined}
							isAlternate={!row().variant.isDefault}
							label={
								row().variant.key && row().weapon.variants.length > 1
									? t(`analyzer:comp.rangeVariant.${row().variant.key!}`)
									: undefined
							}
						/>
						<div class={styles.rangeValue}>
							{row().variant.range.toFixed(1)}
						</div>
					</div>
				)}
			</For>
			<For each={props.specialRanges} keyed={(special) => special.slot}>
				{(special) => (
					<div class={styles.rangeRow}>
						<SpecialWeaponImage
							specialWeaponId={special().specialWeaponId}
							size={28}
						/>
						<RangeTrack
							slot={special().slot}
							range={special().range}
							blastRadius={special().blastRadius}
						/>
						<div class={styles.rangeValue}>{special().range.toFixed(1)}</div>
					</div>
				)}
			</For>
		</div>
	);
}

function RangeTrack(props: {
	slot: number;
	range: number;
	blastRadius?: number;
	/** Where the weapon's other, shorter way of shooting ends */
	shorterReach?: number;
	isAlternate?: boolean;
	label?: string;
}) {
	return (
		<div class={styles.rangeTrack}>
			<div
				class={[
					styles.rangeBar,
					styles.slot,
					{
						[styles.rangeBarWithBlast]: Boolean(props.blastRadius),
						[styles.rangeBarAlternate]: props.isAlternate ?? false,
					},
				]}
				data-slot={props.slot}
				style={{ width: rangePercentage(props.range) }}
			>
				{props.label ? (
					<span class={styles.rangeLabel}>{props.label}</span>
				) : null}
			</div>
			{props.blastRadius ? (
				<div
					class={[styles.rangeBlast, styles.slot]}
					data-slot={props.slot}
					style={{
						left: rangePercentage(props.range),
						width: rangePercentage(props.blastRadius),
					}}
				/>
			) : null}
			{props.shorterReach ? (
				<div
					class={styles.rangeShorterReachTick}
					style={{ left: rangePercentage(props.shorterReach) }}
				/>
			) : null}
		</div>
	);
}

function ComboRow(props: { combo: DamageCombo }) {
	const { t } = useTranslation(["analyzer"]);

	const barTotal = () => Math.max(props.combo.totalDamage, LETHAL_DAMAGE);
	const lethalPosition = () => (LETHAL_DAMAGE / props.combo.totalDamage) * 100;

	return (
		<div class={styles.comboRow}>
			<div class={styles.comboBar}>
				<For each={props.combo.segments} keyed={false}>
					{(segment) => (
						<ComboSegment segment={segment()} barTotal={barTotal()} />
					)}
				</For>
				{lethalPosition() < 100 ? (
					<div
						class={styles.lethalLine}
						style={{ left: `${lethalPosition()}%` }}
					/>
				) : null}
			</div>
			<div class={styles.comboTotal}>
				<span
					class={[
						styles.comboDamage,
						{
							[styles.comboDamageLethal]:
								props.combo.totalDamage >= LETHAL_DAMAGE,
						},
					]}
				>
					{props.combo.totalDamage.toFixed(1)}
				</span>
				<span class={styles.comboHits}>
					{t("analyzer:comp.hits", { count: props.combo.hitCount })}
				</span>
			</div>
		</div>
	);
}

function ComboSegment(props: { segment: DamageSegment; barTotal: number }) {
	const width = () =>
		((props.segment.damageValue * props.segment.count) / props.barTotal) * 100;

	return (
		<div
			class={[styles.comboSegment, styles.slot]}
			data-slot={props.segment.weaponSlot}
			style={{ width: `${width()}%` }}
		>
			<SegmentIcon segment={props.segment} />
			<span class={styles.segmentDamage}>
				{props.segment.damageValue}
				{props.segment.count > 1 ? (
					<span class={styles.segmentMultiplier}>×{props.segment.count}</span>
				) : null}
			</span>
		</div>
	);
}

function SegmentIcon(props: { segment: DamageSegment }) {
	const params = () => mainWeaponParams(props.segment.weaponId);

	return (
		<>
			{props.segment.isSubWeapon ? (
				<SubWeaponImage subWeaponId={params().subWeaponId} size={18} />
			) : props.segment.isSpecialWeapon ? (
				<SpecialWeaponImage
					specialWeaponId={params().specialWeaponId}
					size={18}
				/>
			) : (
				<WeaponImage
					weaponSplId={props.segment.weaponId}
					variant="build"
					size={22}
				/>
			)}
		</>
	);
}

function rangePercentage(range: number) {
	return `${Math.min(range / RANGE_CHART_MAX, 1) * 100}%`;
}
