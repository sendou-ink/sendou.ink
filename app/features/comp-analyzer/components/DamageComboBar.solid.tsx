// twin-of: DamageComboBar.tsx@81f04751b49c
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	Image,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { MAX_AP } from "~/features/build-analyzer/analyzer-constants";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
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

function DamageComboBar(props: DamageComboBarProps) {
	const { t } = useTranslation(["analyzer", "weapons"]);

	const thresholdPosition = () =>
		(LETHAL_DAMAGE / props.combo.totalDamage) * 100;
	const inkDamage = () =>
		props.inkTimeFrames ? LETHAL_DAMAGE - props.combo.totalDamage : 0;
	const totalWithInk = () =>
		props.inkTimeFrames
			? LETHAL_DAMAGE
			: Math.max(props.combo.totalDamage, LETHAL_DAMAGE);

	return (
		<div class={styles.comboRow}>
			<div class={styles.barSection}>
				{props.inkTimeFrames ? (
					<InkTimeSegment
						inkDamage={inkDamage()}
						totalDamage={totalWithInk()}
						inkTimeFrames={props.inkTimeFrames}
					/>
				) : null}
				<For each={props.combo.segments} keyed={false}>
					{(segment) => (
						<SegmentBar
							segment={segment()}
							totalDamage={totalWithInk()}
							damageTypeLabel={t(`analyzer:damage.${segment().damageType}`)}
							onToggleFilter={props.onToggleFilter}
						/>
					)}
				</For>
				{thresholdPosition() < 100 && !props.inkTimeFrames ? (
					<div
						class={styles.thresholdLine}
						style={{ left: `${thresholdPosition()}%` }}
					/>
				) : null}
			</div>
			<div class={styles.totalSection}>
				<span class={styles.totalDamage}>
					{props.combo.totalDamage.toFixed(1)}
				</span>
				<span class={styles.hitCount}>
					{t("analyzer:comp.hits", { count: props.combo.hitCount })}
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

function SegmentBar(props: SegmentBarProps) {
	const widthPercent = () =>
		((props.segment.damageValue * props.segment.count) / props.totalDamage) *
		100;
	const slotColor = () => SLOT_COLORS[props.segment.weaponSlot] ?? "yellow";

	const handleFilterClick = () => {
		props.onToggleFilter({
			weaponId: props.segment.weaponId,
			weaponType: weaponTypeFromSegment(props.segment),
			damageType: props.segment.damageType,
		});
	};

	return (
		<div class={styles.segmentWrapper} style={{ width: `${widthPercent()}%` }}>
			<div class={styles.segment} data-slot-color={slotColor()}>
				<WeaponIcon
					weaponId={props.segment.weaponId}
					isSubWeapon={props.segment.isSubWeapon}
					isSpecialWeapon={props.segment.isSpecialWeapon}
				/>
				<span class={styles.damageValue} data-testid="damage-combo-value">
					{props.segment.damageValue}
					{props.segment.count > 1 ? (
						<span class={styles.hitMultiplier}>×{props.segment.count}</span>
					) : null}
				</span>
			</div>
			<button
				type="button"
				class={[styles.damageTypeLabel, "truncate"]}
				onClick={handleFilterClick}
				data-testid="damage-combo-type"
			>
				{props.damageTypeLabel}
			</button>
		</div>
	);
}

interface InkTimeSegmentProps {
	inkDamage: number;
	totalDamage: number;
	inkTimeFrames: number;
}

function InkTimeSegment(props: InkTimeSegmentProps) {
	const widthPercent = () => (props.inkDamage / props.totalDamage) * 100;

	return (
		<div class={styles.segmentWrapper} style={{ width: `${widthPercent()}%` }}>
			<div class={styles.inkTimeSegment}>
				<Image path={abilityImageUrl("RES")} alt="" size={18} />
				<span class={styles.inkTimeDamage}>{props.inkDamage.toFixed(1)}</span>
			</div>
			<div class={styles.inkTimeLabel} data-testid="damage-combo-ink-time">
				{props.inkTimeFrames}f
			</div>
		</div>
	);
}

interface WeaponIconProps {
	weaponId: MainWeaponId;
	isSubWeapon: boolean;
	isSpecialWeapon: boolean;
}

function WeaponIcon(props: WeaponIconProps) {
	return (
		<>
			{props.isSubWeapon ? (
				<SubWeaponImage
					subWeaponId={mainWeaponParams(props.weaponId).subWeaponId}
					size={18}
					class={styles.subSpecialWeaponIcon}
				/>
			) : props.isSpecialWeapon ? (
				<SpecialWeaponImage
					specialWeaponId={mainWeaponParams(props.weaponId).specialWeaponId}
					size={18}
					class={styles.subSpecialWeaponIcon}
				/>
			) : (
				<WeaponImage
					weaponSplId={props.weaponId}
					variant="build"
					size={24}
					class={styles.weaponIcon}
				/>
			)}
		</>
	);
}

interface FilteredItemProps {
	filterKey: DamageCombos.ExcludedDamageKey;
	onRestore: (key: DamageCombos.ExcludedDamageKey) => void;
}

function FilteredItem(props: FilteredItemProps) {
	const { t } = useTranslation(["analyzer", "weapons"]);

	return (
		<button
			type="button"
			class={styles.filteredItem}
			onClick={() => props.onRestore(props.filterKey)}
			data-testid="damage-combo-filtered-item"
		>
			<WeaponIcon
				weaponId={props.filterKey.weaponId}
				isSubWeapon={props.filterKey.weaponType === "sub"}
				isSpecialWeapon={props.filterKey.weaponType === "special"}
			/>
			<span>{t(`analyzer:damage.${props.filterKey.damageType}`)}</span>
		</button>
	);
}

interface DamageComboListProps {
	weaponIds: MainWeaponId[];
	excludedKeys: DamageCombos.ExcludedDamageKey[];
	onExcludedKeysChange: (keys: DamageCombos.ExcludedDamageKey[]) => void;
}

export function DamageComboList(props: DamageComboListProps) {
	const { t } = useTranslation(["analyzer"]);
	const [initialTargetResAp, commitTargetResAp] = useTargetResAp();
	const [initialTargetSubDefenseAp, commitTargetSubDefenseAp] =
		useTargetSubDefenseAp();
	const [targetResAp, setTargetResAp] = createSeededSignal(() =>
		initialTargetResAp(),
	);
	const [targetSubDefenseAp, setTargetSubDefenseAp] = createSeededSignal(() =>
		initialTargetSubDefenseAp(),
	);
	const [isCollapsed, setIsCollapsed] = createSignal(false);
	const subDefenseSliderId = createUniqueId();
	const resSliderId = createUniqueId();
	const [singleWeaponCombos, setSingleWeaponCombos] = useSingleWeaponCombos();

	const singleWeaponOnly = () => props.weaponIds.length === 1;
	const includeSingleWeaponCombos = () =>
		singleWeaponOnly() || singleWeaponCombos();

	const allDamageKeys = createMemo(() =>
		DamageCombos.damageKeys(props.weaponIds, targetSubDefenseAp()),
	);
	const validExcludedKeys = createMemo(() => {
		const allDamageKeyStrings = new Set(allDamageKeys().map(filterKeyToString));
		return props.excludedKeys.filter((key) =>
			allDamageKeyStrings.has(filterKeyToString(key)),
		);
	});

	const combos = createMemo(() =>
		DamageCombos.calculate(
			props.weaponIds,
			validExcludedKeys(),
			targetSubDefenseAp(),
			undefined,
			includeSingleWeaponCombos(),
		),
	);

	const handleToggleFilter = (key: DamageCombos.ExcludedDamageKey) => {
		const keyString = filterKeyToString(key);
		const exists = props.excludedKeys.some(
			(k) => filterKeyToString(k) === keyString,
		);

		if (exists) {
			props.onExcludedKeysChange(
				props.excludedKeys.filter((k) => filterKeyToString(k) !== keyString),
			);
		} else {
			props.onExcludedKeysChange([...props.excludedKeys, key]);
		}
	};

	const handleRemoveAll = () => {
		props.onExcludedKeysChange(allDamageKeys());
	};

	const handleClearAll = () => {
		props.onExcludedKeysChange([]);
	};

	return (
		<Show when={props.weaponIds.length >= 1}>
			<div class={styles.container} data-testid="damage-combo-list">
				<button
					type="button"
					class={styles.header}
					onClick={() => setIsCollapsed(!isCollapsed())}
					data-testid="damage-combo-toggle"
				>
					<span class={styles.headerTitle}>
						{t("analyzer:comp.damageCombos")}
					</span>
					<span class={styles.collapseIcon}>{isCollapsed() ? "+" : "-"}</span>
				</button>
				{isCollapsed() ? null : (
					<div class={styles.content} data-testid="damage-combo-content">
						<div class={styles.slidersContainer}>
							<Image path={abilityImageUrl("SRU")} alt="" size={24} />
							<label class={styles.resSliderLabel} for={subDefenseSliderId}>
								{t("analyzer:comp.enemySubDef")}
							</label>
							<input
								id={subDefenseSliderId}
								type="range"
								min={0}
								max={MAX_AP}
								value={targetSubDefenseAp()}
								onInput={(e) =>
									setTargetSubDefenseAp(Number(e.currentTarget.value))
								}
								onPointerUp={() =>
									commitTargetSubDefenseAp(targetSubDefenseAp())
								}
								onKeyUp={() => commitTargetSubDefenseAp(targetSubDefenseAp())}
								onBlur={() => commitTargetSubDefenseAp(targetSubDefenseAp())}
								class={styles.resSlider}
							/>
							<span class={styles.resSliderValue}>
								{targetSubDefenseAp()} AP
							</span>
							<Image path={abilityImageUrl("RES")} alt="" size={24} />
							<label class={styles.resSliderLabel} for={resSliderId}>
								{t("analyzer:comp.enemyRes")}
							</label>
							<input
								id={resSliderId}
								type="range"
								min={0}
								max={MAX_AP}
								value={targetResAp()}
								onInput={(e) => setTargetResAp(Number(e.currentTarget.value))}
								onPointerUp={() => commitTargetResAp(targetResAp())}
								onKeyUp={() => commitTargetResAp(targetResAp())}
								onBlur={() => commitTargetResAp(targetResAp())}
								class={styles.resSlider}
							/>
							<span class={styles.resSliderValue}>{targetResAp()} AP</span>
						</div>
						<div class={styles.singleWeaponToggleRow}>
							<SendouSwitch
								isSelected={includeSingleWeaponCombos()}
								onChange={setSingleWeaponCombos}
								isDisabled={singleWeaponOnly()}
							>
								{t("analyzer:comp.singleWeaponCombos")}
							</SendouSwitch>
						</div>
						<div class={styles.filterControlsRow}>
							<button
								type="button"
								class={styles.filterControlButton}
								onClick={handleRemoveAll}
								disabled={validExcludedKeys().length === allDamageKeys().length}
							>
								{t("analyzer:comp.removeAll")}
							</button>
							<button
								type="button"
								class={styles.filterControlButton}
								onClick={handleClearAll}
								disabled={validExcludedKeys().length === 0}
							>
								{t("analyzer:comp.addAll")}
							</button>
						</div>
						{validExcludedKeys().length > 0 ? (
							<div class={styles.filteredItemsRow}>
								<For each={validExcludedKeys()} keyed={filterKeyToString}>
									{(key) => (
										<FilteredItem
											filterKey={key()}
											onRestore={handleToggleFilter}
										/>
									)}
								</For>
							</div>
						) : null}
						<For each={combos()} keyed={false}>
							{(combo) => {
								const inkTimeFrames = () =>
									DamageCombos.inkTimeToKill(
										combo().totalDamage,
										targetResAp(),
									);

								return (
									<Show
										when={
											!(combo().totalDamage < 100 && inkTimeFrames() === null)
										}
									>
										<DamageComboBar
											combo={combo()}
											inkTimeFrames={inkTimeFrames()}
											onToggleFilter={handleToggleFilter}
										/>
									</Show>
								);
							}}
						</For>
					</div>
				)}
			</div>
		</Show>
	);
}
