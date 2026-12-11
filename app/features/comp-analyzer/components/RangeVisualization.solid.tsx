// twin-of: RangeVisualization.tsx@e53459554bf3
import { createMemo, createSignal, For, Show } from "solid-js";
import { SendouSwitch } from "~/components/elements/Switch";
import { SpecialWeaponImage, WeaponImage } from "~/components/Image";
import { Eye, EyeOff } from "~/components/icons/lucide";
import type { RangeVariantKey } from "~/features/build-analyzer/analyzer-types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import {
	useHiddenRanges,
	useRangeVariants,
	useSpecialRanges,
} from "../comp-analyzer-hooks";
import * as SpecialWeaponRange from "../core/SpecialWeaponRange";
import * as WeaponRange from "../core/WeaponRange";
import styles from "./RangeVisualization.module.css";

const SLOT_COLORS = ["#f5d742", "#f5b8d0", "#90e8a8", "#8cd4f5"] as const;

const BENCHMARK_COLORS = [
	"rgba(100, 100, 120, 0.5)",
	"rgba(100, 100, 120, 0.5)",
] as const;

const CHART_WIDTH = 600;
const CHART_HEIGHT = 240;
const CHART_PADDING = { top: 20, right: 60, bottom: 30, left: 50 };
const CHART_INNER_WIDTH =
	CHART_WIDTH - CHART_PADDING.left - CHART_PADDING.right;
const MAX_RANGE = 32;

const ALTERNATE_VARIANT_DASH = "6,4";

interface RangeVisualizationProps {
	weaponIds: MainWeaponId[];
}

export function RangeVisualization(props: RangeVisualizationProps) {
	const { t } = useTranslation(["analyzer", "weapons"]);
	const [isCollapsed, setIsCollapsed] = createSignal(false);
	const { enabledVariantKeys, setEnabledVariantKeys } = useRangeVariants();
	const [showSpecialRanges, setShowSpecialRanges] = useSpecialRanges();
	const { hiddenWeaponIds, toggleHidden } = useHiddenRanges();

	const weaponsWithRange = createMemo(() =>
		WeaponRange.ofWeapons(props.weaponIds, enabledVariantKeys),
	);
	const shownWeapons = createMemo(() =>
		weaponsWithRange().filter(
			(weapon) => !hiddenWeaponIds().includes(weapon.weaponId),
		),
	);
	const benchmarkTrajectories = WeaponRange.benchmarkTrajectories();

	const maxY = () => {
		const allYValues: number[] = [];
		for (const weapon of shownWeapons()) {
			for (const variant of weapon.variants) {
				for (const point of variant.trajectory ?? []) {
					if (point.y >= 0) {
						allYValues.push(point.y);
					}
				}
			}
		}

		return Math.max(...allYValues, 2);
	};

	const handleToggleVariant = (
		weapon: WeaponRange.WeaponWithRange,
		key: RangeVariantKey,
	) => {
		const nextKeys = WeaponRange.toggleVariant(weapon, key);
		if (!nextKeys) return;

		setEnabledVariantKeys(weapon.weaponId, nextKeys);
	};

	return (
		<Show when={weaponsWithRange().length > 0}>
			<div class={styles.container} data-testid="range-visualization">
				<button
					type="button"
					class={styles.header}
					onClick={() => setIsCollapsed(!isCollapsed())}
					data-testid="range-toggle"
				>
					<span class={styles.headerTitle}>
						{t("analyzer:comp.weaponRanges")}
					</span>
					<span class={styles.collapseIcon}>{isCollapsed() ? "+" : "-"}</span>
				</button>
				{!isCollapsed() ? (
					<div class={styles.content}>
						<div class={styles.benchmarkLegend}>
							{WeaponRange.BENCHMARK_WEAPON_IDS.map((weaponId) => (
								<div class={styles.legendItem}>
									<span class={styles.legendLine} />
									<span class={styles.legendLabel}>
										{t(`weapons:MAIN_${weaponId}`)}
									</span>
								</div>
							))}
						</div>
						<div class={styles.chartContainer}>
							<WeaponLegend
								weapons={weaponsWithRange()}
								hiddenWeaponIds={hiddenWeaponIds()}
								onToggleVariant={handleToggleVariant}
								onToggleHidden={toggleHidden}
							/>
							<TrajectoryChart
								weapons={shownWeapons()}
								benchmarkTrajectories={benchmarkTrajectories}
								maxY={maxY()}
							/>
							<div class={styles.specialRangesToggleRow}>
								<SendouSwitch
									isSelected={showSpecialRanges()}
									onChange={setShowSpecialRanges}
									data-testid="special-ranges-switch"
								>
									{t("analyzer:comp.specialRanges")}
								</SendouSwitch>
							</div>
							{showSpecialRanges() ? (
								<SpecialRangeRows weaponIds={props.weaponIds} />
							) : null}
						</div>
					</div>
				) : null}
			</div>
		</Show>
	);
}

function WeaponLegend(props: {
	weapons: WeaponRange.WeaponWithRange[];
	hiddenWeaponIds: MainWeaponId[];
	onToggleVariant: (
		weapon: WeaponRange.WeaponWithRange,
		key: RangeVariantKey,
	) => void;
	onToggleHidden: (weaponId: MainWeaponId) => void;
}) {
	const { t } = useTranslation(["analyzer"]);

	return (
		<div class={styles.weaponLegend}>
			<For
				each={props.weapons}
				keyed={(weapon) => `${weapon.weaponId}-${weapon.slot}`}
			>
				{(weapon) => {
					const color = () => SLOT_COLORS[weapon().slot % SLOT_COLORS.length];
					const isHidden = () =>
						props.hiddenWeaponIds.includes(weapon().weaponId);

					return (
						<div
							class={[
								styles.weaponLegendItem,
								{ [styles.weaponLegendItemHidden]: isHidden() },
							]}
						>
							<VisibilityToggle
								weaponId={weapon().weaponId}
								isHidden={isHidden()}
								onToggle={() => props.onToggleHidden(weapon().weaponId)}
							/>
							{weapon().allVariantKeys.length === 0 ? (
								<>
									<span
										class={styles.weaponLegendColor}
										style={{ "background-color": color() }}
									/>
									<span class={styles.weaponLegendRange}>
										{weapon().variants[0].range.toFixed(1)}
									</span>
									<LethalRangeLabel lethal={weapon().variants[0].lethal} />
								</>
							) : (
								<For
									each={WeaponRange.variantsOf(weapon().weaponId).filter(
										(variant) => variant.key !== null,
									)}
									keyed={(variant) => variant.key}
								>
									{(variant) => {
										const key = () => variant().key as RangeVariantKey;
										const isShown = () =>
											weapon().variants.some((shown) => shown.key === key());

										return (
											<button
												type="button"
												class={[
													styles.variantChip,
													{ [styles.variantChipHidden]: !isShown() },
												]}
												aria-pressed={isShown() ? "true" : "false"}
												disabled={isHidden()}
												onClick={() => props.onToggleVariant(weapon(), key())}
												data-testid={`range-variant-${key()}`}
											>
												<VariantLineSample
													color={color()}
													isDefault={variant().isDefault}
												/>
												<span>{t(`analyzer:comp.rangeVariant.${key()}`)}</span>
												<span class={styles.weaponLegendRange}>
													{variant().range.toFixed(1)}
												</span>
												<LethalRangeLabel lethal={variant().lethal} />
											</button>
										);
									}}
								</For>
							)}
						</div>
					);
				}}
			</For>
		</div>
	);
}

function VisibilityToggle(props: {
	weaponId: MainWeaponId;
	isHidden: boolean;
	onToggle: () => void;
}) {
	const { t } = useTranslation(["analyzer", "weapons"]);
	const weaponName = () => t(`weapons:MAIN_${props.weaponId}`);

	return (
		<button
			type="button"
			class={styles.visibilityToggle}
			aria-pressed={!props.isHidden ? "true" : "false"}
			aria-label={
				props.isHidden
					? t("analyzer:comp.showInRangeChart", { weapon: weaponName() })
					: t("analyzer:comp.hideFromRangeChart", { weapon: weaponName() })
			}
			onClick={() => props.onToggle()}
			data-testid={`range-visibility-${props.weaponId}`}
		>
			<WeaponImage weaponSplId={props.weaponId} variant="build" size={24} />
			{props.isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
		</button>
	);
}

function VariantLineSample(props: { color: string; isDefault: boolean }) {
	return (
		<svg width={16} height={4} aria-hidden="true" class={styles.variantLine}>
			<line
				x1={0}
				y1={2}
				x2={16}
				y2={2}
				stroke={props.color}
				stroke-width={3}
				stroke-dasharray={props.isDefault ? undefined : "4,3"}
			/>
		</svg>
	);
}

function LethalRangeLabel(props: {
	lethal: WeaponRange.LethalRange | undefined;
}) {
	const { t } = useTranslation(["analyzer"]);

	return (
		<Show when={props.lethal}>
			{(lethal) => (
				<span class={styles.lethalRange}>
					{t("analyzer:comp.lethalRange", {
						shots: lethal().shots,
						distance: lethal().distance.toFixed(1),
					})}
				</span>
			)}
		</Show>
	);
}

interface TrajectoryChartProps {
	weapons: WeaponRange.WeaponWithRange[];
	benchmarkTrajectories: WeaponRange.BenchmarkTrajectory[];
	maxY: number;
}

function TrajectoryChart(props: TrajectoryChartProps) {
	const minY = 0;
	const innerHeight = CHART_HEIGHT - CHART_PADDING.top - CHART_PADDING.bottom;

	const xScale = (z: number) => (z / MAX_RANGE) * CHART_INNER_WIDTH;
	const yScale = (y: number) =>
		innerHeight - ((y - minY) / (props.maxY - minY)) * innerHeight;

	const trajectoryToPath = (
		trajectory: WeaponRange.TrajectoryPoint[],
	): string => {
		const points = clampToGround(trajectory).map(
			(p) => `${xScale(p.z)},${yScale(p.y)}`,
		);
		if (points.length === 0) return "";

		return `M ${points.join(" L ")}`;
	};

	const groundY = () => yScale(0);

	const xTicks: number[] = [];
	const xStep = Math.ceil(MAX_RANGE / 5);
	for (let x = 0; x <= MAX_RANGE; x += xStep) {
		xTicks.push(x);
	}

	const yTicks = createMemo(() => {
		const ticks: number[] = [];
		const yStep = Math.ceil((props.maxY - minY) / 4);
		for (let y = Math.ceil(minY); y <= props.maxY; y += yStep) {
			ticks.push(y);
		}
		return ticks;
	});

	const shownVariants = createMemo(() =>
		props.weapons.flatMap((weapon) =>
			weapon.variants.map((variant) => ({
				id: `${weapon.weaponId}-${weapon.slot}-${variant.key}`,
				color: SLOT_COLORS[weapon.slot % SLOT_COLORS.length],
				variant,
			})),
		),
	);

	return (
		<svg
			viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
			class={styles.chart}
			preserveAspectRatio="xMidYMid meet"
		>
			<g transform={`translate(${CHART_PADDING.left}, ${CHART_PADDING.top})`}>
				{xTicks.map((tick) => (
					<line
						x1={xScale(tick)}
						y1={0}
						x2={xScale(tick)}
						y2={innerHeight}
						stroke="var(--color-border)"
						stroke-width={0.5}
					/>
				))}
				<For each={yTicks()}>
					{(tick) => (
						<line
							x1={0}
							y1={yScale(tick)}
							x2={CHART_INNER_WIDTH}
							y2={yScale(tick)}
							stroke="var(--color-border)"
							stroke-width={0.5}
						/>
					)}
				</For>

				<line
					x1={0}
					y1={groundY()}
					x2={CHART_INNER_WIDTH}
					y2={groundY()}
					stroke="var(--color-text-high)"
					stroke-width={1}
				/>

				<For each={props.benchmarkTrajectories}>
					{(benchmark, index) => (
						<line
							x1={xScale(benchmark.range)}
							y1={0}
							x2={xScale(benchmark.range)}
							y2={innerHeight}
							stroke={BENCHMARK_COLORS[index() % BENCHMARK_COLORS.length]}
							stroke-width={2}
							stroke-dasharray="4,4"
						/>
					)}
				</For>

				<For each={shownVariants()} keyed={(shown) => shown.id}>
					{(shown) => (
						<Show when={shown().variant.trajectory}>
							{(trajectory) => (
								<path
									d={trajectoryToPath(trajectory())}
									fill="none"
									stroke={shown().color}
									stroke-width={2.5}
									stroke-dasharray={
										shown().variant.isDefault
											? undefined
											: ALTERNATE_VARIANT_DASH
									}
								/>
							)}
						</Show>
					)}
				</For>

				<For each={shownVariants()} keyed={(shown) => shown.id}>
					{(shown) => {
						const blastPoint = () => {
							const { variant } = shown();
							if (!variant.blastRadius || !variant.trajectory) return null;
							return clampToGround(variant.trajectory).at(-1) ?? null;
						};

						return (
							<Show when={blastPoint()}>
								{(point) => (
									<circle
										cx={xScale(point().z)}
										cy={yScale(point().y)}
										r={xScale(shown().variant.blastRadius!)}
										fill={`${shown().color}33`}
										stroke={shown().color}
										stroke-width={1}
										stroke-dasharray={
											shown().variant.isDefault
												? undefined
												: ALTERNATE_VARIANT_DASH
										}
									/>
								)}
							</Show>
						);
					}}
				</For>

				<For each={shownVariants()} keyed={(shown) => shown.id}>
					{(shown) => {
						const markerY = () => {
							const { variant } = shown();
							if (!variant.lethal || !variant.trajectory) return null;
							return heightAt(variant.trajectory, variant.lethal.distance);
						};

						return (
							<Show when={markerY() !== null}>
								<circle
									cx={xScale(shown().variant.lethal!.distance)}
									cy={yScale(markerY()!)}
									r={4}
									fill={shown().color}
									stroke="var(--color-bg)"
									stroke-width={1.5}
									data-testid="lethal-range-marker"
								/>
							</Show>
						);
					}}
				</For>

				{xTicks.map((tick) => (
					<text
						x={xScale(tick)}
						y={innerHeight + 15}
						text-anchor="middle"
						font-size="10"
						fill="var(--color-text-high)"
					>
						{tick}
					</text>
				))}

				<For each={yTicks()}>
					{(tick) => (
						<text
							x={-8}
							y={yScale(tick) + 3}
							text-anchor="end"
							font-size="10"
							fill="var(--color-text-high)"
						>
							{tick}
						</text>
					)}
				</For>

				<text
					x={CHART_INNER_WIDTH / 2}
					y={innerHeight + 25}
					text-anchor="middle"
					font-size="11"
					fill="var(--color-text-high)"
				>
					z
				</text>
				<text
					x={-25}
					y={innerHeight / 2}
					text-anchor="middle"
					font-size="11"
					fill="var(--color-text-high)"
					transform={`rotate(-90, -25, ${innerHeight / 2})`}
				>
					y
				</text>
			</g>
		</svg>
	);
}

/** Special ranges of the comp as bars on the same x scale as the trajectory chart above them */
function SpecialRangeRows(props: { weaponIds: MainWeaponId[] }) {
	const rows = createMemo(() => SpecialWeaponRange.ofWeapons(props.weaponIds));

	const trackStyle = {
		"margin-inline-start": `${(CHART_PADDING.left / CHART_WIDTH) * 100}%`,
		width: `${(CHART_INNER_WIDTH / CHART_WIDTH) * 100}%`,
	};
	const percentageOfTrack = (distance: number) =>
		`${(Math.min(distance, MAX_RANGE) / MAX_RANGE) * 100}%`;

	return (
		<Show when={rows().length > 0}>
			<div class={styles.specialRanges} data-testid="special-ranges">
				<For each={rows()} keyed={(row) => row.slot}>
					{(row) => {
						const color = () => SLOT_COLORS[row().slot % SLOT_COLORS.length];
						return (
							<div class={styles.specialRangeRow}>
								<SpecialWeaponImage
									specialWeaponId={row().specialWeaponId}
									size={24}
									class={styles.specialRangeIcon}
								/>
								<div class={styles.specialRangeTrack} style={trackStyle}>
									<span
										class={styles.specialRangeBar}
										style={{
											width: percentageOfTrack(row().range),
											"background-color": color(),
										}}
									>
										{row().range.toFixed(1)}
										{row().blastRadius
											? ` + ${row().blastRadius!.toFixed(1)}`
											: ""}
									</span>
									{row().blastRadius ? (
										<span
											class={styles.specialRangeBlast}
											style={{
												"inset-inline-start": percentageOfTrack(row().range),
												width: percentageOfTrack(row().blastRadius!),
												"background-color": color(),
											}}
										/>
									) : null}
								</div>
							</div>
						);
					}}
				</For>
			</div>
		</Show>
	);
}

/** The trajectory up to where it reaches the ground (or its last point mid-air) */
function clampToGround(
	trajectory: WeaponRange.TrajectoryPoint[],
): WeaponRange.TrajectoryPoint[] {
	const clampedPoints: WeaponRange.TrajectoryPoint[] = [];
	for (const point of trajectory) {
		if (point.y >= 0) {
			clampedPoints.push(point);
			continue;
		}

		const prevPoint = clampedPoints.at(-1);
		if (prevPoint && prevPoint.y > 0) {
			const t = prevPoint.y / (prevPoint.y - point.y);
			clampedPoints.push({
				z: prevPoint.z + t * (point.z - prevPoint.z),
				y: 0,
			});
		}
		break;
	}

	return clampedPoints;
}

function heightAt(
	trajectory: WeaponRange.TrajectoryPoint[],
	z: number,
): number | null {
	const points = clampToGround(trajectory);
	for (let i = 1; i < points.length; i++) {
		const prevPoint = points[i - 1];
		const point = points[i];
		if (z < prevPoint.z || z > point.z) continue;

		const t =
			point.z === prevPoint.z ? 0 : (z - prevPoint.z) / (point.z - prevPoint.z);
		return prevPoint.y + t * (point.y - prevPoint.y);
	}

	return null;
}
