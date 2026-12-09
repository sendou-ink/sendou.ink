import { useTranslation } from "react-i18next";
import * as R from "remeda";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { FilterBar } from "~/components/filter-bar/FilterBar";
import { WeaponImage } from "~/components/Image";
import { WeaponsPopover } from "~/features/lfg/components/WeaponsPopover";
import { TIERS, type TierName } from "~/features/mmr/mmr-constants";
import { LUTI_DIVS } from "~/features/scrims/scrims-constants";
import { DualSelectFormField } from "~/form/fields/DualSelectFormField";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import * as TournamentLFGFilters from "../core/TournamentLFGFilters";
import { tournamentLfgSearchParams } from "../tournament-lfg-search-params";

const MATCH_MODES = ["ALL", "ANY"] as const;

const DIV_ITEMS = LUTI_DIVS.map((div) => ({ label: div, value: div }));
const TIER_ITEMS = TIERS.map((tier) => ({
	label: tierLabel(tier.name),
	value: tier.name,
}));

/** Filters sorting the tournament LFG page's groups and sub posts, see `TournamentLFGFilters`. */
export function TournamentLFGFilterBar() {
	const { t } = useTranslation(["tournament", "lfg", "forms"]);
	const [{ matchMode, ...filters }, setParams] = useSearchParamsTyped(
		tournamentLfgSearchParams,
	);

	return (
		<FilterBar
			pills={[
				{
					key: "weapons",
					name: t("lfg:filters.Weapon"),
					formattedValue:
						filters.weapons.length > 0 ? (
							<span className="stack horizontal xs">
								{filters.weapons.map((weaponSplId) => (
									<WeaponImage
										key={weaponSplId}
										weaponSplId={weaponSplId}
										size={18}
										variant="badge"
									/>
								))}
							</span>
						) : null,
					onRemove: () => setParams({ weapons: [] }),
					popover: (
						<WeaponsPopover
							weapons={filters.weapons}
							onChange={(weapons) => setParams({ weapons })}
						/>
					),
				},
				{
					key: "plusTier",
					name: t("lfg:filters.PlusTier"),
					formattedValue:
						filters.plusTier !== null
							? filters.plusTier === 1
								? "+1"
								: `+${filters.plusTier} ${t("lfg:filters.orAbove")}`
							: null,
					onAdd: () => setParams({ plusTier: 3 }),
					onRemove: () => setParams({ plusTier: null }),
					popover: (
						<select
							aria-label={t("lfg:filters.PlusTier")}
							className="w-full"
							value={filters.plusTier ?? 3}
							onChange={(e) => setParams({ plusTier: Number(e.target.value) })}
						>
							<option value="1">+1</option>
							<option value="2">+2 {t("lfg:filters.orAbove")}</option>
							<option value="3">+3 {t("lfg:filters.orAbove")}</option>
						</select>
					),
				},
				{
					key: "div",
					name: t("tournament:lfg.filters.recentDiv"),
					formattedValue: rangeText(filters.minDiv, filters.maxDiv),
					onRemove: () => setParams({ minDiv: null, maxDiv: null }),
					popover: (
						<DualSelectFormField
							name="div"
							fields={[
								{ label: t("forms:labels.scrimMinDiv"), items: DIV_ITEMS },
								{ label: t("forms:labels.scrimMaxDiv"), items: DIV_ITEMS },
							]}
							value={[filters.minDiv, filters.maxDiv]}
							onChange={([minDiv, maxDiv]) => setParams({ minDiv, maxDiv })}
							onBlur={() => {}}
						/>
					),
				},
				{
					key: "currentTier",
					name: t("tournament:lfg.filters.currentRank"),
					formattedValue: tierRangeText(
						filters.minCurrentTier,
						filters.maxCurrentTier,
					),
					onRemove: () =>
						setParams({ minCurrentTier: null, maxCurrentTier: null }),
					popover: (
						<DualSelectFormField
							name="currentTier"
							fields={[
								{ label: t("lfg:filters.MinTier"), items: TIER_ITEMS },
								{ label: t("lfg:filters.MaxTier"), items: TIER_ITEMS },
							]}
							value={[filters.minCurrentTier, filters.maxCurrentTier]}
							onChange={([minCurrentTier, maxCurrentTier]) =>
								setParams({ minCurrentTier, maxCurrentTier })
							}
							onBlur={() => {}}
						/>
					),
				},
				{
					key: "peakTier",
					name: t("tournament:lfg.filters.peakRank"),
					formattedValue: tierRangeText(
						filters.minPeakTier,
						filters.maxPeakTier,
					),
					onRemove: () => setParams({ minPeakTier: null, maxPeakTier: null }),
					popover: (
						<DualSelectFormField
							name="peakTier"
							fields={[
								{ label: t("lfg:filters.MinTier"), items: TIER_ITEMS },
								{ label: t("lfg:filters.MaxTier"), items: TIER_ITEMS },
							]}
							value={[filters.minPeakTier, filters.maxPeakTier]}
							onChange={([minPeakTier, maxPeakTier]) =>
								setParams({ minPeakTier, maxPeakTier })
							}
							onBlur={() => {}}
						/>
					),
				},
			]}
			onReset={
				TournamentLFGFilters.isAnyFilterActive(filters)
					? () =>
							setParams({
								weapons: [],
								plusTier: null,
								minDiv: null,
								maxDiv: null,
								minCurrentTier: null,
								maxCurrentTier: null,
								minPeakTier: null,
								maxPeakTier: null,
							})
					: undefined
			}
			actions={
				<SendouChipRadioGroup
					aria-label={t("tournament:lfg.filters.matchMode")}
				>
					{MATCH_MODES.map((mode) => (
						<SendouChipRadio
							key={mode}
							name="matchMode"
							value={mode}
							checked={matchMode === mode}
							onChange={() => setParams({ matchMode: mode })}
						>
							{mode === "ALL"
								? t("tournament:lfg.filters.matchAll")
								: t("tournament:lfg.filters.matchAny")}
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
			}
		/>
	);
}

function rangeText(min: string | null, max: string | null) {
	if (min === null && max === null) return null;

	return `${min ?? "…"}–${max ?? "…"}`;
}

function tierRangeText(min: TierName | null, max: TierName | null) {
	return rangeText(min && tierLabel(min), max && tierLabel(max));
}

function tierLabel(tier: TierName) {
	return R.capitalize(tier.toLowerCase());
}
