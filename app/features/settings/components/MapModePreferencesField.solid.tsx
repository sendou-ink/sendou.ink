// twin-of: MapModePreferencesField.tsx@9455da0c3d81
import { createSignal, For, Show } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { ModeImage } from "~/components/Image";
import { Check, ChevronRight } from "~/components/icons/lucide";
import type { Preference, UserMapModePreferences } from "~/db/tables-json";
import {
	BANNED_MAPS,
	SENDOUQ_MAP_POOL,
} from "~/features/match-profile/banned-maps";
import * as MapWinRates from "~/features/match-profile/core/MapWinRates";
import { AMOUNT_OF_MAPS_IN_POOL_PER_MODE } from "~/features/match-profile/match-profile-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { stageImageUrl } from "~/utils/urls";
import styles from "./MapModePreferencesField.module.css";

const PREFERENCE_OPTIONS = ["AVOID", "NEUTRAL", "PREFER"] as const;
const PREFERENCE_LABEL_KEYS = {
	AVOID: "settings:matchProfile.maps.avoid",
	NEUTRAL: "settings:matchProfile.maps.neutral",
	PREFER: "settings:matchProfile.maps.prefer",
} as const;
const SORT_ORDERS: MapWinRates.SortOrder[] = ["DEFAULT", "BEST", "WORST"];

type PreferenceOption = (typeof PREFERENCE_OPTIONS)[number];

export function preferencesFromRaw(
	raw: UserMapModePreferences | null | undefined,
): UserMapModePreferences {
	if (!raw) return { pool: [], modes: [] };

	return {
		modes: raw.modes,
		pool: raw.pool.map((p) => ({
			mode: p.mode,
			stages: p.stages.filter((s) => !BANNED_MAPS[p.mode].includes(s)),
		})),
	};
}

/** Mode preferences and the map pool of each mode. With `mapResults` the win rate of every mode and map is shown alongside. */
export function MapModePreferencesField(props: {
	value: UserMapModePreferences;
	onChange: (value: UserMapModePreferences) => void;
	mapResults?: MapWinRates.MapResult[];
}) {
	const { t } = useTranslation(["common", "settings"]);
	const [selectedMode, setSelectedMode] = createSignal<ModeShort>(
		modesShort[0],
	);

	const handleModePreferenceChange = (
		mode: ModeShort,
		preference: PreferenceOption,
	) => {
		const newModePreferences = props.value.modes.filter(
			(mp) => mp.mode !== mode,
		);
		if (preference !== "NEUTRAL") {
			newModePreferences.push({ mode, preference });
		}
		props.onChange({ modes: newModePreferences, pool: props.value.pool });
	};

	const handlePoolChange = (mode: ModeShort, stages: StageId[]) => {
		const filtered = props.value.pool.filter((p) => p.mode !== mode);
		filtered.push({ mode, stages });
		props.onChange({ ...props.value, pool: filtered });
	};

	const modePreference = (mode: ModeShort): Preference | undefined =>
		props.value.modes.find((mp) => mp.mode === mode)?.preference;
	const poolOf = (mode: ModeShort) =>
		props.value.pool.find((p) => p.mode === mode)?.stages ?? [];

	const pickableModes = () =>
		modesShort.filter((mode) => modePreference(mode) !== "AVOID");
	const activeMode = () =>
		pickableModes().includes(selectedMode())
			? selectedMode()
			: pickableModes()[0];

	return (
		<div class="stack md">
			{props.mapResults ? (
				<p class="text-xs text-lighter">
					{t("settings:matchProfile.maps.winRatesExplanation")}
				</p>
			) : null}
			<section class={styles.section}>
				<h3 class={styles.heading}>{t("settings:matchProfile.maps.modes")}</h3>
				{modesShort.map((mode) => (
					<ModePreferenceRow
						mode={mode}
						preference={modePreference(mode) ?? "NEUTRAL"}
						onPreferenceChange={(preference) =>
							handleModePreferenceChange(mode, preference)
						}
						mapResults={props.mapResults}
					/>
				))}
			</section>
			<Show when={activeMode()}>
				{(mode) => (
					<MapPoolSection
						mode={mode()}
						modeTabs={pickableModes()}
						onModeChange={setSelectedMode}
						poolOf={poolOf}
						onPoolChange={(stages) => handlePoolChange(mode(), stages)}
						mapResults={props.mapResults}
					/>
				)}
			</Show>
		</div>
	);
}

function ModePreferenceRow(props: {
	mode: ModeShort;
	preference: PreferenceOption;
	onPreferenceChange: (preference: PreferenceOption) => void;
	mapResults?: MapWinRates.MapResult[];
}) {
	const { t } = useTranslation(["settings", "game-misc"]);
	const modeRecord = () =>
		props.mapResults
			? MapWinRates.record(props.mapResults, { mode: props.mode })
			: null;

	return (
		<div
			class={[styles.modeRow, { [styles.modeRowWithoutStats]: !modeRecord() }]}
			data-testid={`mode-preference-row-${props.mode}`}
		>
			<ModeImage mode={props.mode} size={32} />
			<div class={styles.modeName}>
				<span>{t(`game-misc:MODE_LONG_${props.mode}`)}</span>
				<Show when={modeRecord()}>
					{(record) => (
						<span class={styles.record}>
							{record().wins}–{record().losses}
						</span>
					)}
				</Show>
			</div>
			<Show when={modeRecord()}>
				{(record) => <WinRate winLoss={record()} class={styles.modeWinRate} />}
			</Show>
			<SendouChipRadioGroup
				aria-label={`Select preference towards ${props.mode}`}
				class={styles.preferenceChips}
			>
				{PREFERENCE_OPTIONS.map((option) => (
					<SendouChipRadio
						name={`mode-preference-${props.mode}`}
						value={option}
						checked={props.preference === option}
						onChange={() => props.onPreferenceChange(option)}
					>
						{t(PREFERENCE_LABEL_KEYS[option])}
					</SendouChipRadio>
				))}
			</SendouChipRadioGroup>
		</div>
	);
}

function MapPoolSection(props: {
	mode: ModeShort;
	modeTabs: ModeShort[];
	onModeChange: (mode: ModeShort) => void;
	poolOf: (mode: ModeShort) => StageId[];
	onPoolChange: (stages: StageId[]) => void;
	mapResults?: MapWinRates.MapResult[];
}) {
	const { t } = useTranslation(["common", "settings", "game-misc"]);
	const [sortOrder, setSortOrder] =
		createSignal<MapWinRates.SortOrder>("DEFAULT");
	const [wigglingStageId, setWigglingStageId] = createSignal<StageId | null>(
		null,
	);

	const pool = () => props.poolOf(props.mode);
	const poolIsFull = () => pool().length >= AMOUNT_OF_MAPS_IN_POOL_PER_MODE;
	const sortedStages = () =>
		MapWinRates.sortStages({
			stageIds: SENDOUQ_MAP_POOL.parsed[props.mode],
			results: props.mapResults ?? [],
			mode: props.mode,
			order: props.mapResults ? sortOrder() : "DEFAULT",
		});
	const bannedMaps = () => BANNED_MAPS[props.mode];

	const handleStageClick = (stageId: StageId) => {
		if (pool().includes(stageId)) {
			props.onPoolChange(pool().filter((s) => s !== stageId));
			return;
		}

		if (poolIsFull()) {
			setWigglingStageId(stageId);
			return;
		}

		props.onPoolChange([...pool(), stageId].sort((a, b) => a - b));
	};

	return (
		<section class={styles.section}>
			<div class={styles.poolHeader}>
				<h3 class={styles.heading}>{t("common:maps.mapPool")}</h3>
				{props.mapResults ? (
					<div class={styles.sort}>
						<span class="text-xs text-lighter" aria-hidden="true">
							{t("settings:matchProfile.maps.sort")}
						</span>
						<SendouChipRadioGroup
							aria-label={t("settings:matchProfile.maps.sort")}
						>
							{SORT_ORDERS.map((order) => (
								<SendouChipRadio
									name="map-pool-sort"
									value={order}
									checked={sortOrder() === order}
									onChange={() => setSortOrder(order)}
								>
									{t(`settings:matchProfile.maps.sortOrder.${order}`)}
								</SendouChipRadio>
							))}
						</SendouChipRadioGroup>
					</div>
				) : null}
			</div>

			<div class={styles.modeTabs}>
				<For each={props.modeTabs}>
					{(tabMode) => (
						<button
							type="button"
							class={[
								styles.modeTab,
								{ [styles.modeTabActive]: tabMode === props.mode },
							]}
							onClick={() => props.onModeChange(tabMode)}
							aria-pressed={tabMode === props.mode ? "true" : "false"}
							data-testid={`map-pool-mode-tab-${tabMode}`}
						>
							<ModeImage mode={tabMode} size={24} />
							<span class={styles.modeTabCount}>
								{props.poolOf(tabMode).length}/{AMOUNT_OF_MAPS_IN_POOL_PER_MODE}
							</span>
						</button>
					)}
				</For>
			</div>

			<div class={styles.slots}>
				<div class={styles.slotList}>
					{Array.from(
						{ length: AMOUNT_OF_MAPS_IN_POOL_PER_MODE },
						(_, index) => {
							const stageId = () => pool().at(index);

							return (
								<>
									{stageId() === undefined ? (
										<span class={styles.emptySlot}>{index + 1}</span>
									) : (
										<button
											type="button"
											class={styles.filledSlot}
											onClick={() => handleStageClick(stageId()!)}
											aria-label={`Remove ${t(`game-misc:STAGE_${stageId()!}`)}`}
										>
											<img src={`${stageImageUrl(stageId()!)}.avif`} alt="" />
										</button>
									)}
								</>
							);
						},
					)}
				</div>
				<span class="text-xs text-lighter">
					{poolIsFull()
						? t("settings:matchProfile.maps.poolFull")
						: t("settings:matchProfile.maps.pickUpTo", {
								count: AMOUNT_OF_MAPS_IN_POOL_PER_MODE - pool().length,
							})}
				</span>
			</div>

			<div class={styles.mapGrid}>
				<For each={sortedStages()}>
					{(stageId, index) => (
						<MapCard
							mode={props.mode}
							stageId={stageId}
							rank={
								props.mapResults && sortOrder() !== "DEFAULT"
									? index() + 1
									: undefined
							}
							picked={pool().includes(stageId)}
							locked={poolIsFull() && !pool().includes(stageId)}
							wiggle={wigglingStageId() === stageId}
							onWiggleEnd={() => setWigglingStageId(null)}
							onClick={() => handleStageClick(stageId)}
							mapResults={props.mapResults}
						/>
					)}
				</For>
			</div>

			{bannedMaps().length > 0 ? (
				<details class={styles.banned}>
					<summary>
						<ChevronRight class={styles.bannedChevron} />
						{t("settings:matchProfile.maps.bannedCount", {
							count: bannedMaps().length,
						})}
					</summary>
					<div class={styles.bannedList}>
						<For each={bannedMaps().toSorted((a, b) => a - b)}>
							{(stageId) => (
								<span class={styles.bannedMap}>
									<img src={`${stageImageUrl(stageId)}.avif`} alt="" />
									{t(`game-misc:STAGE_${stageId}`)}
								</span>
							)}
						</For>
					</div>
				</details>
			) : null}
		</section>
	);
}

function MapCard(props: {
	mode: ModeShort;
	stageId: StageId;
	rank?: number;
	picked: boolean;
	locked: boolean;
	wiggle: boolean;
	onWiggleEnd: () => void;
	onClick: () => void;
	mapResults?: MapWinRates.MapResult[];
}) {
	const { t } = useTranslation(["settings", "game-misc"]);
	const stageRecord = () =>
		props.mapResults
			? MapWinRates.record(props.mapResults, {
					mode: props.mode,
					stageId: props.stageId,
				})
			: null;
	const hasMaps = () => {
		const record = stageRecord();
		return record ? MapWinRates.rate(record) !== null : false;
	};

	return (
		<button
			type="button"
			class={[
				styles.mapCard,
				{
					[styles.mapCardPicked]: props.picked,
					[styles.mapCardLocked]: props.locked,
					[styles.mapCardWiggle]: props.wiggle,
				},
			]}
			onClick={() => props.onClick()}
			onAnimationEnd={() => {
				if (props.wiggle) props.onWiggleEnd();
			}}
			aria-pressed={props.picked ? "true" : "false"}
			data-testid={`map-pool-${props.mode}-${props.stageId}`}
		>
			<span class={styles.mapCardImage}>
				<img
					src={`${stageImageUrl(props.stageId)}.avif`}
					alt=""
					loading="lazy"
				/>
				{props.picked ? (
					<span class={styles.mapCardCheck}>
						<Check />
					</span>
				) : null}
				{props.rank && hasMaps() ? (
					<span class={styles.mapCardRank}>#{props.rank}</span>
				) : null}
			</span>
			<span class={styles.mapCardBody}>
				<span class={styles.mapCardName}>
					{t(`game-misc:STAGE_${props.stageId}`)}
				</span>
				<Show when={stageRecord()}>
					{(record) => (
						<>
							<span class={styles.mapCardRecord}>
								<WinRatePercentage winLoss={record()} />
								<span class={styles.record}>
									{hasMaps()
										? `${record().wins}–${record().losses}`
										: t("settings:matchProfile.maps.noMaps")}
								</span>
							</span>
							<WinRateBar winLoss={record()} />
						</>
					)}
				</Show>
			</span>
		</button>
	);
}

function WinRate(props: { winLoss: MapWinRates.WinLoss; class?: string }) {
	return (
		<span class={[styles.winRate, props.class]}>
			<WinRatePercentage winLoss={props.winLoss} />
			<WinRateBar winLoss={props.winLoss} />
		</span>
	);
}

function WinRatePercentage(props: { winLoss: MapWinRates.WinLoss }) {
	const percentage = () => {
		const winRate = MapWinRates.rate(props.winLoss);
		return winRate === null ? null : Math.round(winRate * 100);
	};
	const colored = () =>
		percentage() !== null && !MapWinRates.isLowSample(props.winLoss);

	return (
		<span
			class={[
				styles.percentage,
				{
					[styles.percentageWinning]: colored() && percentage()! > 50,
					[styles.percentageEven]: colored() && percentage() === 50,
					[styles.percentageLosing]: colored() && percentage()! < 50,
				},
			]}
		>
			{percentage() === null ? "—" : `${percentage()}%`}
		</span>
	);
}

function WinRateBar(props: { winLoss: MapWinRates.WinLoss }) {
	const winRate = () => MapWinRates.rate(props.winLoss);
	const segment = () => {
		const rate = winRate();
		return rate === null ? null : MapWinRates.barSegment(rate);
	};

	return (
		<span class={styles.bar} aria-hidden="true">
			<Show when={segment()}>
				{(barSegment) => (
					<span
						class={[
							styles.barFill,
							{
								[styles.barFillLosing]: winRate() !== null && winRate()! < 0.5,
							},
						]}
						style={{
							left: `${barSegment().startPercent}%`,
							width: `${barSegment().widthPercent}%`,
						}}
					/>
				)}
			</Show>
			<span class={styles.barCenter} />
		</span>
	);
}
