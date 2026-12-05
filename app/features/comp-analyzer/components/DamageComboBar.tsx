import clsx from "clsx";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	Image,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { MAX_AP } from "~/features/build-analyzer/analyzer-constants";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { abilityImageUrl } from "~/utils/urls";
import { LETHAL_DAMAGE } from "../comp-analyzer-constants";
import {
	useSingleWeaponCombos,
	useTargetResAp,
	useTargetSubDefenseAp,
} from "../comp-analyzer-hooks";
import type { DamageCombo, DamageSegment } from "../comp-analyzer-types";
import * as DamageCombos from "../core/DamageCombos";
import styles from "./DamageComboBar.module.css";

function filterKeyToString(key: DamageCombos.ExcludedDamageKey): string {
	return `${key.weaponId}-${key.weaponType}-${key.damageType}`;
}

function weaponTypeFromSegment(
	segment: DamageSegment,
): "main" | "sub" | "special" {
	if (segment.isSubWeapon) return "sub";
	if (segment.isSpecialWeapon) return "special";
	return "main";
}

const SLOT_COLORS = ["yellow", "pink", "green", "blue"] as const;

interface DamageComboBarProps {
	combo: DamageCombo;
	inkTimeFrames: number | null;
	onToggleFilter: (key: DamageCombos.ExcludedDamageKey) => void;
}

function DamageComboBar({
	combo,
	inkTimeFrames,
	onToggleFilter,
}: DamageComboBarProps) {
	const { t } = useTranslation(["analyzer", "weapons"]);

	const thresholdPosition = (LETHAL_DAMAGE / combo.totalDamage) * 100;
	const inkDamage = inkTimeFrames ? LETHAL_DAMAGE - combo.totalDamage : 0;
	const totalWithInk = inkTimeFrames
		? LETHAL_DAMAGE
		: Math.max(combo.totalDamage, LETHAL_DAMAGE);

	return (
		<div className={styles.comboRow}>
			<div className={styles.barSection}>
				{inkTimeFrames ? (
					<InkTimeSegment
						inkDamage={inkDamage}
						totalDamage={totalWithInk}
						inkTimeFrames={inkTimeFrames}
					/>
				) : null}
				{combo.segments.map((segment, index) => (
					<SegmentBar
						key={index}
						segment={segment}
						totalDamage={totalWithInk}
						damageTypeLabel={t(`analyzer:damage.${segment.damageType}`)}
						onToggleFilter={onToggleFilter}
					/>
				))}
				{thresholdPosition < 100 && !inkTimeFrames ? (
					<div
						className={styles.thresholdLine}
						style={{ left: `${thresholdPosition}%` }}
					/>
				) : null}
			</div>
			<div className={styles.totalSection}>
				<span className={styles.totalDamage}>
					{combo.totalDamage.toFixed(1)}
				</span>
				<span className={styles.hitCount}>
					{t("analyzer:comp.hits", { count: combo.hitCount })}
				</span>
			</div>
		</div>
	);
}

interface SegmentBarProps {
	segment: DamageSegment;
	totalDamage: number;
	damageTypeLabel: string;
	onToggleFilter: (key: DamageCombos.ExcludedDamageKey) => void;
}

function SegmentBar({
	segment,
	totalDamage,
	damageTypeLabel,
	onToggleFilter,
}: SegmentBarProps) {
	const segmentDamage = segment.damageValue * segment.count;
	const widthPercent = (segmentDamage / totalDamage) * 100;
	const slotColor = SLOT_COLORS[segment.weaponSlot] ?? "yellow";

	const handleFilterClick = () => {
		onToggleFilter({
			weaponId: segment.weaponId,
			weaponType: weaponTypeFromSegment(segment),
			damageType: segment.damageType,
		});
	};

	return (
		<div
			className={styles.segmentWrapper}
			style={{ width: `${widthPercent}%` }}
		>
			<div className={styles.segment} data-slot-color={slotColor}>
				<WeaponIcon
					weaponId={segment.weaponId}
					isSubWeapon={segment.isSubWeapon}
					isSpecialWeapon={segment.isSpecialWeapon}
				/>
				<span className={styles.damageValue} data-testid="damage-combo-value">
					{segment.damageValue}
					{segment.count > 1 ? (
						<span className={styles.hitMultiplier}>×{segment.count}</span>
					) : null}
				</span>
			</div>
			<button
				type="button"
				className={clsx(styles.damageTypeLabel, "truncate")}
				onClick={handleFilterClick}
				data-testid="damage-combo-type"
			>
				{damageTypeLabel}
			</button>
		</div>
	);
}

interface InkTimeSegmentProps {
	inkDamage: number;
	totalDamage: number;
	inkTimeFrames: number;
}

function InkTimeSegment({
	inkDamage,
	totalDamage,
	inkTimeFrames,
}: InkTimeSegmentProps) {
	const widthPercent = (inkDamage / totalDamage) * 100;

	return (
		<div
			className={styles.segmentWrapper}
			style={{ width: `${widthPercent}%` }}
		>
			<div className={styles.inkTimeSegment}>
				<Image path={abilityImageUrl("RES")} alt="" size={18} />
				<span className={styles.inkTimeDamage}>{inkDamage.toFixed(1)}</span>
			</div>
			<div className={styles.inkTimeLabel} data-testid="damage-combo-ink-time">
				{inkTimeFrames}f
			</div>
		</div>
	);
}

interface WeaponIconProps {
	weaponId: MainWeaponId;
	isSubWeapon: boolean;
	isSpecialWeapon: boolean;
}

function WeaponIcon({
	weaponId,
	isSubWeapon,
	isSpecialWeapon,
}: WeaponIconProps) {
	if (isSubWeapon) {
		return (
			<SubWeaponImage
				subWeaponId={mainWeaponParams(weaponId).subWeaponId}
				size={18}
				className={styles.subSpecialWeaponIcon}
			/>
		);
	}

	if (isSpecialWeapon) {
		return (
			<SpecialWeaponImage
				specialWeaponId={mainWeaponParams(weaponId).specialWeaponId}
				size={18}
				className={styles.subSpecialWeaponIcon}
			/>
		);
	}

	return (
		<WeaponImage
			weaponSplId={weaponId}
			variant="build"
			size={24}
			className={styles.weaponIcon}
		/>
	);
}

interface FilteredItemProps {
	filterKey: DamageCombos.ExcludedDamageKey;
	onRestore: (key: DamageCombos.ExcludedDamageKey) => void;
}

function FilteredItem({ filterKey, onRestore }: FilteredItemProps) {
	const { t } = useTranslation(["analyzer", "weapons"]);

	return (
		<button
			type="button"
			className={styles.filteredItem}
			onClick={() => onRestore(filterKey)}
			data-testid="damage-combo-filtered-item"
		>
			<WeaponIcon
				weaponId={filterKey.weaponId}
				isSubWeapon={filterKey.weaponType === "sub"}
				isSpecialWeapon={filterKey.weaponType === "special"}
			/>
			<span>{t(`analyzer:damage.${filterKey.damageType}`)}</span>
		</button>
	);
}

interface DamageComboListProps {
	weaponIds: MainWeaponId[];
	excludedKeys: DamageCombos.ExcludedDamageKey[];
	onExcludedKeysChange: (keys: DamageCombos.ExcludedDamageKey[]) => void;
}

export function DamageComboList({
	weaponIds,
	excludedKeys,
	onExcludedKeysChange: setExcludedKeys,
}: DamageComboListProps) {
	const { t } = useTranslation(["analyzer"]);
	const [initialTargetResAp, commitTargetResAp] = useTargetResAp();
	const [initialTargetSubDefenseAp, commitTargetSubDefenseAp] =
		useTargetSubDefenseAp();
	const [targetResAp, setTargetResAp] = useState(initialTargetResAp);
	const [targetSubDefenseAp, setTargetSubDefenseAp] = useState(
		initialTargetSubDefenseAp,
	);
	const [isCollapsed, setIsCollapsed] = useState(false);
	const subDefenseSliderId = useId();
	const resSliderId = useId();
	const [singleWeaponCombos, setSingleWeaponCombos] = useSingleWeaponCombos();

	const singleWeaponOnly = weaponIds.length === 1;
	const includeSingleWeaponCombos = singleWeaponOnly || singleWeaponCombos;

	const allDamageKeys = DamageCombos.damageKeys(weaponIds, targetSubDefenseAp);
	const allDamageKeyStrings = new Set(allDamageKeys.map(filterKeyToString));
	const validExcludedKeys = excludedKeys.filter((key) =>
		allDamageKeyStrings.has(filterKeyToString(key)),
	);

	const combos = DamageCombos.calculate(
		weaponIds,
		validExcludedKeys,
		targetSubDefenseAp,
		undefined,
		includeSingleWeaponCombos,
	);

	if (weaponIds.length < 1) {
		return null;
	}

	const handleToggleFilter = (key: DamageCombos.ExcludedDamageKey) => {
		const keyString = filterKeyToString(key);
		const exists = excludedKeys.some((k) => filterKeyToString(k) === keyString);

		if (exists) {
			setExcludedKeys(
				excludedKeys.filter((k) => filterKeyToString(k) !== keyString),
			);
		} else {
			setExcludedKeys([...excludedKeys, key]);
		}
	};

	const handleRemoveAll = () => {
		setExcludedKeys(allDamageKeys);
	};

	const handleClearAll = () => {
		setExcludedKeys([]);
	};

	return (
		<div className={styles.container} data-testid="damage-combo-list">
			<button
				type="button"
				className={styles.header}
				onClick={() => setIsCollapsed(!isCollapsed)}
				data-testid="damage-combo-toggle"
			>
				<span className={styles.headerTitle}>
					{t("analyzer:comp.damageCombos")}
				</span>
				<span className={styles.collapseIcon}>{isCollapsed ? "+" : "-"}</span>
			</button>
			{isCollapsed ? null : (
				<div className={styles.content} data-testid="damage-combo-content">
					<div className={styles.slidersContainer}>
						<Image path={abilityImageUrl("SRU")} alt="" size={24} />
						<label
							className={styles.resSliderLabel}
							htmlFor={subDefenseSliderId}
						>
							{t("analyzer:comp.enemySubDef")}
						</label>
						<input
							id={subDefenseSliderId}
							type="range"
							min={0}
							max={MAX_AP}
							value={targetSubDefenseAp}
							onChange={(e) => setTargetSubDefenseAp(Number(e.target.value))}
							onPointerUp={() => commitTargetSubDefenseAp(targetSubDefenseAp)}
							onKeyUp={() => commitTargetSubDefenseAp(targetSubDefenseAp)}
							onBlur={() => commitTargetSubDefenseAp(targetSubDefenseAp)}
							className={styles.resSlider}
						/>
						<span className={styles.resSliderValue}>
							{targetSubDefenseAp} AP
						</span>
						<Image path={abilityImageUrl("RES")} alt="" size={24} />
						<label className={styles.resSliderLabel} htmlFor={resSliderId}>
							{t("analyzer:comp.enemyRes")}
						</label>
						<input
							id={resSliderId}
							type="range"
							min={0}
							max={MAX_AP}
							value={targetResAp}
							onChange={(e) => setTargetResAp(Number(e.target.value))}
							onPointerUp={() => commitTargetResAp(targetResAp)}
							onKeyUp={() => commitTargetResAp(targetResAp)}
							onBlur={() => commitTargetResAp(targetResAp)}
							className={styles.resSlider}
						/>
						<span className={styles.resSliderValue}>{targetResAp} AP</span>
					</div>
					<div className={styles.singleWeaponToggleRow}>
						<SendouSwitch
							isSelected={includeSingleWeaponCombos}
							onChange={setSingleWeaponCombos}
							isDisabled={singleWeaponOnly}
						>
							{t("analyzer:comp.singleWeaponCombos")}
						</SendouSwitch>
					</div>
					<div className={styles.filterControlsRow}>
						<button
							type="button"
							className={styles.filterControlButton}
							onClick={handleRemoveAll}
							disabled={validExcludedKeys.length === allDamageKeys.length}
						>
							{t("analyzer:comp.removeAll")}
						</button>
						<button
							type="button"
							className={styles.filterControlButton}
							onClick={handleClearAll}
							disabled={validExcludedKeys.length === 0}
						>
							{t("analyzer:comp.addAll")}
						</button>
					</div>
					{validExcludedKeys.length > 0 ? (
						<div className={styles.filteredItemsRow}>
							{validExcludedKeys.map((key) => (
								<FilteredItem
									key={filterKeyToString(key)}
									filterKey={key}
									onRestore={handleToggleFilter}
								/>
							))}
						</div>
					) : null}
					{combos.map((combo, index) => {
						const inkTimeFrames = DamageCombos.inkTimeToKill(
							combo.totalDamage,
							targetResAp,
						);
						if (combo.totalDamage < 100 && inkTimeFrames === null) {
							return null;
						}
						return (
							<DamageComboBar
								key={index}
								combo={combo}
								inkTimeFrames={inkTimeFrames}
								onToggleFilter={handleToggleFilter}
							/>
						);
					})}
				</div>
			)}
		</div>
	);
}
