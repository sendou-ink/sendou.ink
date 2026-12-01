import { useState } from "react";
import { useTranslation } from "react-i18next";
import * as R from "remeda";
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
import { Input } from "~/components/Input";
import { MAX_AP } from "~/features/build-analyzer/analyzer-constants";
import type { AnyWeapon } from "~/features/build-analyzer/analyzer-types";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import { abilityImageUrl } from "~/utils/urls";
import { LETHAL_DAMAGE } from "../comp-analyzer-constants";
import { useSelectedWeapons } from "../comp-analyzer-hooks";
import * as ComboSearch from "../core/ComboSearch";
import styles from "./ComboSearchModule.module.css";

const MAX_DAMAGE = LETHAL_DAMAGE - 1;

/** Up to three digits (clamped to the max), with at most one decimal */
const DAMAGE_INPUT_PATTERN = /^(\d{1,3}(\.\d?)?)?$/;

const TABS = [
	{ type: "MAIN", labelKey: "analyzer:stat.category.main" },
	{ type: "SUB", labelKey: "analyzer:stat.category.sub" },
	{ type: "SPECIAL", labelKey: "analyzer:stat.category.special" },
] as const;

export function ComboSearchModule() {
	const { t } = useTranslation(["analyzer"]);
	const [isCollapsed, setIsCollapsed] = useState(false);
	const [selectedWeaponIds] = useSelectedWeapons();
	const [damage, setDamage] = useState("");
	const [subDefenseAp, setSubDefenseAp] = useState(0);

	const suggestions = ComboSearch.suggestions(selectedWeaponIds, subDefenseAp);

	const updateDamage = (value: string) => {
		if (!DAMAGE_INPUT_PATTERN.test(value)) return;

		setDamage(Number(value) > MAX_DAMAGE ? String(MAX_DAMAGE) : value);
	};

	return (
		<div className={styles.container} data-testid="combo-search">
			<button
				type="button"
				className={styles.header}
				onClick={() => setIsCollapsed(!isCollapsed)}
			>
				<span className={styles.headerTitle}>
					{t("analyzer:comp.comboSearch")}
				</span>
				<span className={styles.collapseIcon}>{isCollapsed ? "+" : "-"}</span>
			</button>
			{isCollapsed ? null : (
				<div className={styles.content}>
					<SendouTabs padded={false}>
						<div className={styles.tabRow}>
							<div className={styles.tabs}>
								<SendouTabList fullWidth>
									{TABS.map((tab) => (
										<SendouTab key={tab.type} id={tab.type}>
											{t(tab.labelKey)}
										</SendouTab>
									))}
								</SendouTabList>
							</div>
							{suggestions.length > 0 ? (
								<div className={styles.suggestions}>
									{suggestions.map((suggestion) => (
										<button
											key={`${suggestion.weaponType}-${suggestion.damageType}-${suggestion.minDamage}-${suggestion.damage}-${suggestion.weaponIds.join("-")}`}
											type="button"
											className={styles.suggestion}
											data-active={
												damage !== "" && Number(damage) === suggestion.minDamage
													? "true"
													: undefined
											}
											onClick={() => updateDamage(String(suggestion.minDamage))}
										>
											<SuggestionIcons suggestion={suggestion} />
											<span className={styles.suggestionDamage}>
												{formatDamageRange(
													suggestion.minDamage,
													suggestion.damage,
												)}
											</span>
											<span>
												{t(`analyzer:damage.${suggestion.damageType}`)}
											</span>
										</button>
									))}
								</div>
							) : null}
							<div className={styles.inputRow}>
								<Input
									className={styles.damageInput}
									value={damage}
									onChange={(e) => updateDamage(e.target.value)}
									aria-label={t("analyzer:damage.header.damage")}
									placeholder={t("analyzer:damage.header.damage")}
									testId="combo-search-input"
								/>
								<label className={styles.subDefense}>
									{t("analyzer:comp.enemySubDef")}
									<span className={styles.subDefenseControl}>
										<Image path={abilityImageUrl("SRU")} alt="" size={18} />
										<input
											type="range"
											min={0}
											max={MAX_AP}
											value={subDefenseAp}
											onChange={(e) => setSubDefenseAp(Number(e.target.value))}
											className={styles.subDefenseSlider}
											data-testid="combo-search-sub-defense"
										/>
										<span className={styles.subDefenseValue}>
											{subDefenseAp} {t("analyzer:abilityPoints.short")}
										</span>
									</span>
								</label>
							</div>
						</div>
						{TABS.map((tab) => (
							<SendouTabPanel
								key={tab.type}
								id={tab.type}
								className={styles.panel}
							>
								<ComboSearchResults
									damage={damage}
									weaponType={tab.type}
									subDefenseAp={subDefenseAp}
								/>
							</SendouTabPanel>
						))}
					</SendouTabs>
				</div>
			)}
		</div>
	);
}

function ComboSearchResults({
	damage,
	weaponType,
	subDefenseAp,
}: {
	damage: string;
	weaponType: AnyWeapon["type"];
	subDefenseAp: number;
}) {
	const { t } = useTranslation(["analyzer", "common"]);

	if (!damage) return null;

	const results = ComboSearch.search(Number(damage), weaponType, subDefenseAp);

	if (results.length === 0) {
		return <div className="no-results">{t("common:noResults")}</div>;
	}

	const resultsByHitCount = Object.entries(
		R.groupBy(results, (result) => result.hitCount),
	);

	return (
		<div className={styles.results}>
			{resultsByHitCount.map(([hitCount, hitCountResults]) => (
				<div key={hitCount} className={styles.hitGroup}>
					<div className={styles.hitGroupHeader}>
						{t("analyzer:comp.hits", { count: Number(hitCount) })}
					</div>
					{hitCountResults.map((result) => (
						<div
							key={`${result.weapon.id}-${result.damageType}-${result.damageValue}`}
							className={styles.row}
							data-testid="combo-search-row"
						>
							<div className={styles.weapon}>
								<ResultWeapon weapon={result.weapon} />
							</div>
							<span className={styles.damage}>
								{formatDamageRange(
									result.minDamageValue * result.hitCount,
									result.damageValue * result.hitCount,
								)}
							</span>
							<span className={styles.damageType}>
								<span className="truncate">
									{t(`analyzer:damage.${result.damageType}`)}
								</span>
								{result.hitCount > 1 ? (
									<span className={styles.perHitDamage}>
										{formatDamageRange(
											result.minDamageValue,
											result.damageValue,
										)}
									</span>
								) : null}
							</span>
							<span className={styles.hits}>
								{t("analyzer:comp.hits", { count: result.hitCount })}
							</span>
						</div>
					))}
				</div>
			))}
		</div>
	);
}

function formatDamageRange(minDamage: number, maxDamage: number) {
	const min = Number(minDamage.toFixed(1));
	const max = Number(maxDamage.toFixed(1));

	return min === max ? String(max) : `${min}–${max}`;
}

function SuggestionIcons({
	suggestion,
}: {
	suggestion: ComboSearch.ComboSearchSuggestion;
}) {
	const [firstWeaponId] = suggestion.weaponIds;

	return (
		<span className={styles.suggestionIcons}>
			{suggestion.weaponType === "MAIN" ? (
				suggestion.weaponIds.map((weaponId, index) => (
					<WeaponImage
						key={index}
						weaponSplId={weaponId}
						variant="build"
						size={24}
					/>
				))
			) : suggestion.weaponType === "SUB" ? (
				<SubWeaponImage
					subWeaponId={mainWeaponParams(firstWeaponId).subWeaponId}
					size={18}
				/>
			) : (
				<SpecialWeaponImage
					specialWeaponId={mainWeaponParams(firstWeaponId).specialWeaponId}
					size={18}
				/>
			)}
		</span>
	);
}

function ResultWeapon({ weapon }: { weapon: AnyWeapon }) {
	const { t } = useTranslation(["weapons"]);

	switch (weapon.type) {
		case "MAIN":
			return (
				<>
					<WeaponImage weaponSplId={weapon.id} variant="build" size={32} />
					<span className="truncate">{t(`weapons:MAIN_${weapon.id}`)}</span>
				</>
			);
		case "SUB":
			return (
				<>
					<SubWeaponImage subWeaponId={weapon.id} size={24} />
					<span className="truncate">{t(`weapons:SUB_${weapon.id}`)}</span>
				</>
			);
		case "SPECIAL":
			return (
				<>
					<SpecialWeaponImage specialWeaponId={weapon.id} size={24} />
					<span className="truncate">{t(`weapons:SPECIAL_${weapon.id}`)}</span>
				</>
			);
	}
}
