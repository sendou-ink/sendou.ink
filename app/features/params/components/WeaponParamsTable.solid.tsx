// twin-of: WeaponParamsTable.tsx@46c2a6ea37b4
import * as R from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { InfoPopover } from "~/components/InfoPopover";
import {
	ChartColumnBig,
	ChevronDown,
	ChevronUp,
	EyeOff,
	X,
} from "~/components/icons/lucide";
import { translateDamageReceiver } from "~/features/object-damage-calculator/calculator-constants";
import type { DamageReceiver } from "~/features/object-damage-calculator/calculator-types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import { useSearchParam } from "~/modules/search-params/hooks";
import { weaponSlug } from "~/utils/english-weapon-names";
import { weaponParamsPage } from "~/utils/urls";
import { getParamExplanation } from "../core/param-explanations";
import * as WeaponParams from "../core/WeaponParams";
import { weaponParamsSearchParams } from "../params-search-params";
import { SPECIAL_POINTS_PARAM_KEY } from "../weapon-params-constants";
import type {
	DamageMultiplierWithHistory,
	ParamComparisonEntry,
	ParamValueWithHistory,
	SpecialPointWithHistory,
	WeaponParamKind,
	WeaponParamsTableProps,
} from "../weapon-params-types";
import { weaponOfKind, weaponTranslationKey } from "../weapon-params-types";
import { ParamComparisonDialog } from "./ParamComparisonDialog";
import styles from "./WeaponParamsTable.module.css";

const DAMAGE_RATE_INFO_CATEGORY = "DamageRateInfo";

export function WeaponParamImage(props: {
	kind: WeaponParamKind;
	id: number;
	size: number;
}) {
	return (
		<>
			{props.kind === "sub" ? (
				<SubWeaponImage
					subWeaponId={props.id as SubWeaponId}
					size={props.size}
				/>
			) : props.kind === "special" ? (
				<SpecialWeaponImage
					specialWeaponId={props.id as SpecialWeaponId}
					size={props.size}
				/>
			) : (
				<WeaponImage
					weaponSplId={props.id as MainWeaponId}
					variant="badge"
					size={props.size}
				/>
			)}
		</>
	);
}

function useWeaponParamNaming(kind: () => WeaponParamKind) {
	const { t } = useTranslation(["weapons"]);

	const name = (id: number): string =>
		t(weaponTranslationKey(kind(), id) as never);

	const slug = (id: number) => weaponSlug(weaponOfKind(kind(), id));

	return { name, slug };
}

export function WeaponParamsTable(props: WeaponParamsTableProps) {
	const { t } = useTranslation(["weapons", "common", "analyzer", "params"]);
	const naming = useWeaponParamNaming(() => props.kind);
	const [expandedRows, setExpandedRows] = createSignal<Set<string>>(new Set());
	const [comparison, setComparison] = createSignal<{
		label: string;
		entries: ParamComparisonEntry[];
	} | null>(null);

	const paramsByCategory = createMemo(() =>
		Object.entries(
			R.groupBy(
				WeaponParams.allParamKeys(props.weaponParams),
				(def) => def.category,
			),
		),
	);

	const toggleRow = (fullKey: string) => {
		setExpandedRows((prev) => {
			const next = new Set(prev);
			if (next.has(fullKey)) {
				next.delete(fullKey);
			} else {
				next.add(fullKey);
			}
			return next;
		});
	};

	const sortedWeaponIds = () => [
		props.currentWeaponId,
		...props.categoryWeaponIds.filter((id) => id !== props.currentWeaponId),
	];

	const [hiddenParamIds, setHiddenWeaponIds] = useSearchParam(
		weaponParamsSearchParams,
		"hidden",
	);
	const hiddenWeaponIds = createMemo(() =>
		hiddenParamIds().filter(
			(id) =>
				id !== props.currentWeaponId && props.categoryWeaponIds.includes(id),
		),
	);

	const visibleWeaponIds = createMemo(() => {
		const hiddenSet = new Set(hiddenWeaponIds());
		return sortedWeaponIds().filter((id) => !hiddenSet.has(id));
	});

	const hideWeapon = (weaponId: number) =>
		setHiddenWeaponIds([...hiddenWeaponIds(), weaponId]);
	const restoreWeapon = (weaponId: number) =>
		setHiddenWeaponIds(hiddenWeaponIds().filter((id) => id !== weaponId));
	const showAllWeapons = () => setHiddenWeaponIds([]);

	const currentWeaponHasParam = (category: string, key: string) => {
		return Boolean(
			props.weaponParams[String(props.currentWeaponId)]?.categories[category]?.[
				key
			],
		);
	};

	const rowHasHistory = (category: string, key: string) => {
		return visibleWeaponIds().some((id) => {
			const param = props.weaponParams[String(id)]?.categories[category]?.[key];
			return param && WeaponParams.hasHistory(param);
		});
	};

	// bars only for plain numbers; compare button needs at least two weapons left
	const comparisonEntries = (
		getValue: (weaponId: number) => number | string | undefined,
	) =>
		visibleWeaponIds()
			.map((weaponId) => {
				const value = getValue(weaponId);
				return typeof value === "number"
					? { weaponId, value, name: naming.name(weaponId) }
					: null;
			})
			.filter((entry): entry is ParamComparisonEntry => entry !== null);

	const openComparison = (label: string, entries: ParamComparisonEntry[]) =>
		setComparison({ label, entries });

	return (
		<>
			<div class={styles.container}>
				{hiddenWeaponIds().length > 0 ? (
					<HiddenWeaponsBar
						kind={props.kind}
						hiddenWeaponIds={hiddenWeaponIds()}
						onRestore={restoreWeapon}
						onShowAll={showAllWeapons}
					/>
				) : null}
				<table class={styles.table}>
					<thead class={styles.thead}>
						<tr>
							<th class={styles.paramHeader}>{t("params:header.parameter")}</th>
							<For each={visibleWeaponIds()}>
								{(weaponId) => (
									<th class={styles.weaponHeader}>
										<a
											href={weaponParamsPage(naming.slug(weaponId))}
											class={styles.weaponHeaderContent}
										>
											<WeaponParamImage
												kind={props.kind}
												id={weaponId}
												size={32}
											/>
											<span class={[styles.weaponName, "truncate"]}>
												{naming.name(weaponId)}
											</span>
										</a>
										{weaponId !== props.currentWeaponId ? (
											<SendouButton
												variant="minimal-destructive"
												size="miniscule"
												shape="square"
												icon={<X />}
												class={styles.hideButton}
												onClick={() => hideWeapon(weaponId)}
												aria-label={t("common:actions.hide")}
												testId={`hide-weapon-${weaponId}`}
											/>
										) : null}
									</th>
								)}
							</For>
						</tr>
					</thead>
					<tbody>
						{props.kind === "main" && props.specialPoints ? (
							<SpecialPointsRow
								visibleWeaponIds={visibleWeaponIds()}
								specialPoints={props.specialPoints}
								isExpanded={expandedRows().has(SPECIAL_POINTS_PARAM_KEY)}
								onToggle={() => toggleRow(SPECIAL_POINTS_PARAM_KEY)}
							/>
						) : null}
						<For each={paramsByCategory()} keyed={([category]) => category}>
							{(entry) => {
								const category = () => entry()[0];
								const filteredParams = createMemo(() =>
									entry()[1].filter(({ key }) =>
										currentWeaponHasParam(category(), key),
									),
								);

								return (
									<Show when={filteredParams().length > 0}>
										<tr>
											<td
												colspan={visibleWeaponIds().length + 1}
												class={styles.categoryHeader}
											>
												{category()}
											</td>
										</tr>
										<For
											each={filteredParams()}
											keyed={(param) => param.fullKey}
										>
											{(param) => {
												const isExpanded = () =>
													expandedRows().has(param().fullKey);
												const hasHistory = () =>
													rowHasHistory(category(), param().key);
												const explanation = () =>
													getParamExplanation(category(), param().key);

												return (
													<tr
														class={{
															[styles.expandableRow]: hasHistory(),
														}}
													>
														<td
															class={styles.paramName}
															onClick={() => {
																if (hasHistory()) toggleRow(param().fullKey);
															}}
														>
															<div class={styles.paramNameInner}>
																<span class={styles.paramNameText}>
																	{param().key}
																</span>
																{hasHistory() ? (
																	<span class={styles.historyIndicator}>
																		{isExpanded() ? (
																			<ChevronUp size={14} />
																		) : (
																			<ChevronDown size={14} />
																		)}
																	</span>
																) : null}
																{explanation() ? (
																	// biome-ignore lint/a11y/noStaticElementInteractions: stops the help popover click from toggling the history row
																	<span
																		class={styles.paramInfo}
																		onClick={(e) => e.stopPropagation()}
																	>
																		<InfoPopover tiny>
																			{explanation()}
																		</InfoPopover>
																	</span>
																) : null}
																<ComparisonButton
																	label={param().key}
																	entries={comparisonEntries(
																		(weaponId) =>
																			props.weaponParams[String(weaponId)]
																				?.categories[category()]?.[param().key]
																				?.current,
																	)}
																	onCompare={openComparison}
																/>
															</div>
														</td>
														<For each={visibleWeaponIds()}>
															{(weaponId) => (
																<ParamCell
																	param={
																		props.weaponParams[String(weaponId)]
																			?.categories[category()]?.[param().key]
																	}
																	isExpanded={isExpanded()}
																/>
															)}
														</For>
													</tr>
												);
											}}
										</For>
									</Show>
								);
							}}
						</For>
						{props.damageMultipliers ? (
							<DamageRateInfoSection
								visibleWeaponIds={visibleWeaponIds()}
								currentWeaponId={props.currentWeaponId}
								damageMultipliers={props.damageMultipliers}
								expandedRows={expandedRows()}
								onToggle={toggleRow}
								comparisonEntries={comparisonEntries}
								onCompare={openComparison}
							/>
						) : null}
					</tbody>
				</table>
			</div>
			<ParamsLegend />
			<Show when={comparison()}>
				{(shown) => (
					<ParamComparisonDialog
						kind={props.kind}
						label={shown().label}
						entries={shown().entries}
						currentWeaponId={props.currentWeaponId}
						onClose={() => setComparison(null)}
					/>
				)}
			</Show>
		</>
	);
}

function ComparisonButton(props: {
	label: string;
	entries: ParamComparisonEntry[];
	onCompare: (label: string, entries: ParamComparisonEntry[]) => void;
}) {
	const { t } = useTranslation(["params"]);

	return (
		<Show when={props.entries.length >= 2}>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: stops the compare button click from toggling the history row */}
			<span class={styles.paramInfo} onClick={(e) => e.stopPropagation()}>
				<SendouButton
					variant="minimal"
					size="miniscule"
					shape="square"
					icon={<ChartColumnBig />}
					onClick={() => props.onCompare(props.label, props.entries)}
					aria-label={t("params:compare.action")}
					testId="compare-param"
				/>
			</span>
		</Show>
	);
}

function ParamsLegend() {
	const { t } = useTranslation(["params"]);

	return (
		<dl class={styles.legend}>
			<dt class={styles.legendTitle}>{t("params:legend.title")}</dt>
			<dd class={styles.legendItem}>{t("params:legend.damage")}</dd>
			<dd class={styles.legendItem}>{t("params:legend.frames")}</dd>
			<dd class={styles.legendItem}>{t("params:legend.powerUp")}</dd>
			<dd class={styles.legendItem}>
				<span class={styles.defaultValue}>{t("params:defaultValue")}</span>
				{": "}
				{t("params:legend.default")}
			</dd>
		</dl>
	);
}

function DamageRateInfoSection(props: {
	visibleWeaponIds: number[];
	currentWeaponId: number;
	damageMultipliers: Record<string, DamageMultiplierWithHistory[]>;
	expandedRows: Set<string>;
	onToggle: (fullKey: string) => void;
	comparisonEntries: (
		getValue: (weaponId: number) => number | string | undefined,
	) => ParamComparisonEntry[];
	onCompare: (label: string, entries: ParamComparisonEntry[]) => void;
}) {
	const { t } = useTranslation(["weapons", "analyzer", "game-misc"]);

	const targets = createMemo(() =>
		(props.damageMultipliers[String(props.currentWeaponId)] ?? []).map(
			(multiplier) => multiplier.target,
		),
	);

	const multiplierFor = (weaponId: number, target: string) =>
		props.damageMultipliers[String(weaponId)]?.find((m) => m.target === target);

	return (
		<Show when={targets().length > 0}>
			<tr>
				<td
					colspan={props.visibleWeaponIds.length + 1}
					class={styles.categoryHeader}
				>
					{DAMAGE_RATE_INFO_CATEGORY}
				</td>
			</tr>
			<For each={targets()}>
				{(target) => {
					const fullKey = `${DAMAGE_RATE_INFO_CATEGORY}.${target}`;
					const isExpanded = () => props.expandedRows.has(fullKey);
					const hasHistory = () =>
						props.visibleWeaponIds.some(
							(id) => (multiplierFor(id, target)?.history.length ?? 0) > 0,
						);
					const targetLabel = () =>
						translateDamageReceiver(t, target as DamageReceiver);

					return (
						<tr class={{ [styles.expandableRow]: hasHistory() }}>
							<td
								class={styles.paramName}
								onClick={() => {
									if (hasHistory()) props.onToggle(fullKey);
								}}
							>
								<div class={styles.paramNameInner}>
									<span class={styles.paramNameText}>{targetLabel()}</span>
									<ComparisonButton
										label={targetLabel()}
										entries={props.comparisonEntries(
											(weaponId) => multiplierFor(weaponId, target)?.current,
										)}
										onCompare={props.onCompare}
									/>
									{hasHistory() ? (
										<span class={styles.historyIndicator}>
											{isExpanded() ? (
												<ChevronUp size={14} />
											) : (
												<ChevronDown size={14} />
											)}
										</span>
									) : null}
								</div>
							</td>
							<For each={props.visibleWeaponIds}>
								{(weaponId) => (
									<ParamCell
										param={multiplierFor(weaponId, target)}
										isExpanded={isExpanded()}
									/>
								)}
							</For>
						</tr>
					);
				}}
			</For>
		</Show>
	);
}

function HiddenWeaponsBar(props: {
	kind: WeaponParamKind;
	hiddenWeaponIds: number[];
	onRestore: (weaponId: number) => void;
	onShowAll: () => void;
}) {
	const { t } = useTranslation(["weapons", "common"]);
	const naming = useWeaponParamNaming(() => props.kind);

	return (
		<div class={styles.hiddenBar}>
			<EyeOff
				size={16}
				class={styles.hiddenBarLabel}
				aria-label={t("common:actions.showAll")}
			/>
			<For each={props.hiddenWeaponIds}>
				{(weaponId) => (
					<SendouButton
						variant="minimal"
						size="miniscule"
						class={styles.hiddenBadge}
						onClick={() => props.onRestore(weaponId)}
						testId={`restore-weapon-${weaponId}`}
					>
						<WeaponParamImage kind={props.kind} id={weaponId} size={20} />
						<span class={[styles.hiddenBadgeName, "truncate"]}>
							{naming.name(weaponId)}
						</span>
						<X size={12} />
					</SendouButton>
				)}
			</For>
			<SendouButton
				variant="minimal"
				size="miniscule"
				onClick={props.onShowAll}
				testId="show-all-weapons"
			>
				{t("common:actions.showAll")}
			</SendouButton>
		</div>
	);
}

function SpecialPointsRow(props: {
	visibleWeaponIds: number[];
	specialPoints: Record<string, SpecialPointWithHistory[]>;
	isExpanded: boolean;
	onToggle: () => void;
}) {
	const { t } = useTranslation(["analyzer"]);

	const hasHistory = () =>
		props.visibleWeaponIds.some((id) =>
			props.specialPoints[String(id)]?.some((kit) => kit.history.length > 0),
		);

	return (
		<tr class={{ [styles.expandableRow]: hasHistory() }}>
			<td
				class={styles.paramName}
				onClick={() => {
					if (hasHistory()) props.onToggle();
				}}
			>
				<div class={styles.paramNameInner}>
					<span class={styles.paramNameText}>
						{t("analyzer:stat.specialPoints")}
					</span>
					{hasHistory() ? (
						<span class={styles.historyIndicator}>
							{props.isExpanded ? (
								<ChevronUp size={14} />
							) : (
								<ChevronDown size={14} />
							)}
						</span>
					) : null}
				</div>
			</td>
			<For each={props.visibleWeaponIds}>
				{(weaponId) => (
					<SpecialPointCell
						kits={props.specialPoints[String(weaponId)] ?? []}
						isExpanded={props.isExpanded}
					/>
				)}
			</For>
		</tr>
	);
}

function SpecialPointCell(props: {
	kits: SpecialPointWithHistory[];
	isExpanded: boolean;
}) {
	const kitsWithHistory = () =>
		props.kits.filter((kit) => kit.history.length > 0);
	const showHistory = () => props.isExpanded && kitsWithHistory().length > 0;
	const multiKit = () => props.kits.length > 1;

	return (
		<Show
			when={props.kits.length > 0}
			fallback={
				<td class={styles.paramCell}>
					<span class={styles.noValue}>—</span>
				</td>
			}
		>
			<td class={styles.paramCell}>
				<div class={styles.cellContent}>
					<div class={styles.specialPointKits}>
						<For each={props.kits}>
							{(kit) => (
								<div class={styles.specialPointKit}>
									{multiKit() ? (
										<WeaponImage
											weaponSplId={kit.weaponId}
											variant="badge"
											size={18}
										/>
									) : null}
									<span class={styles.currentValue}>{kit.current}</span>
								</div>
							)}
						</For>
					</div>
					{kitsWithHistory().length > 0 && !props.isExpanded ? (
						<span class={styles.historyBadge}>{kitsWithHistory().length}</span>
					) : null}
				</div>
				{showHistory() ? (
					<div class={styles.specialPointHistory}>
						<For each={kitsWithHistory()}>
							{(kit) => (
								<div class={styles.specialPointHistoryKit}>
									{multiKit() ? (
										<WeaponImage
											weaponSplId={kit.weaponId}
											variant="badge"
											size={16}
										/>
									) : null}
									<div class={styles.specialPointHistoryKitList}>
										<For each={kit.history.toReversed()}>
											{(entry) => (
												<div class={styles.historyItem}>
													<span class={styles.historyValue}>{entry.value}</span>
													<span class={styles.historyVersion}>
														{entry.version}
													</span>
												</div>
											)}
										</For>
									</div>
								</div>
							)}
						</For>
					</div>
				) : null}
			</td>
		</Show>
	);
}

function ParamCell(props: {
	param: ParamValueWithHistory | undefined;
	isExpanded: boolean;
}) {
	const { t } = useTranslation(["params"]);

	return (
		<Show
			when={props.param}
			fallback={
				<td class={styles.paramCell}>
					<span class={styles.noValue}>—</span>
				</td>
			}
		>
			{(param) => (
				<td class={styles.paramCell}>
					<div class={styles.cellContent}>
						<span
							class={[
								styles.currentValue,
								{ [styles.defaultValue]: param().isDefault },
							]}
							title={param().isDefault ? t("params:defaultValue") : undefined}
						>
							{WeaponParams.formatValue(param().current)}
						</span>
						{param().history.length > 0 && !props.isExpanded ? (
							<span class={styles.historyBadge}>{param().history.length}</span>
						) : null}
					</div>
					{props.isExpanded && param().history.length > 0 ? (
						<div class={styles.historyList}>
							<For each={param().history.toReversed()}>
								{(entry) => (
									<div class={styles.historyItem}>
										<span class={styles.historyValue}>
											{WeaponParams.formatValue(entry.value)}
										</span>
										<span class={styles.historyVersion}>{entry.version}</span>
									</div>
								)}
							</For>
						</div>
					) : null}
				</td>
			)}
		</Show>
	);
}
