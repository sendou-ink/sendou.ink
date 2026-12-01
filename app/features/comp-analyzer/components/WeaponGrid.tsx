import { SearchIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "~/components/EmptyState";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	OutlinedImage,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { Input } from "~/components/Input";
import { Label } from "~/components/Label";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import { filterWeapon } from "~/modules/in-game-lists/utils";
import {
	mainWeaponIds,
	specialWeaponIds,
	subWeaponIds,
	weaponCategories,
	weaponIdToType,
} from "~/modules/in-game-lists/weapon-ids";
import { weaponCategoryUrl } from "~/utils/urls";
import { MAX_WEAPONS } from "../comp-analyzer-constants";
import type { CategorizationType } from "../comp-analyzer-types";
import styles from "./WeaponGrid.module.css";

const WEAPON_ICON_SIZE = 36;
const LOADOUT_ICON_SIZE = 20;

interface WeaponGridProps {
	selectedWeaponIds: MainWeaponId[];
	onWeaponClick: (weaponId: MainWeaponId) => void;
	categorization: CategorizationType;
	onCategorizationChange: (categorization: CategorizationType) => void;
	hideAltSkins: boolean;
	onHideAltSkinsChange: (hideAltSkins: boolean) => void;
	isCollapsed: boolean;
	onToggleCollapse: () => void;
	/** Shown in the top row, before the search */
	actions: React.ReactNode;
}

export function WeaponGrid({
	selectedWeaponIds,
	onWeaponClick,
	categorization,
	onCategorizationChange,
	hideAltSkins,
	onHideAltSkinsChange,
	isCollapsed,
	onToggleCollapse,
	actions,
}: WeaponGridProps) {
	const { t } = useTranslation(["weapons", "analyzer", "common"]);
	const [searchTerm, setSearchTerm] = useState("");
	const isMaxSelected = selectedWeaponIds.length >= MAX_WEAPONS;

	const trimmedSearchTerm = searchTerm.trim();

	const handleSearchChange = (value: string) => {
		setSearchTerm(value);
		if (isCollapsed && value.trim()) {
			onToggleCollapse();
		}
	};

	const handleWeaponClick = (weaponId: MainWeaponId) => {
		onWeaponClick(weaponId);
		setSearchTerm("");
	};
	const hasAltSkinSelected = selectedWeaponIds.some(
		(weaponId) => weaponIdToType(weaponId) === "ALT_SKIN",
	);
	const groupedWeapons = groupWeaponsByType(categorization)
		.map((group) => ({
			...group,
			weaponIds: group.weaponIds.filter(
				(weaponId) =>
					!(
						hideAltSkins &&
						!hasAltSkinSelected &&
						weaponIdToType(weaponId) === "ALT_SKIN"
					) &&
					filterWeapon({
						weapon: { type: "MAIN", id: weaponId },
						weaponName: t(`weapons:MAIN_${weaponId}`),
						searchTerm: trimmedSearchTerm,
					}),
			),
		}))
		.filter((group) => group.weaponIds.length > 0);

	return (
		<div className={styles.container} data-testid="weapon-grid">
			<div className={styles.toolbar}>
				<Input
					type="search"
					className={styles.search}
					icon={<SearchIcon />}
					value={searchTerm}
					onChange={(e) => handleSearchChange(e.target.value)}
					placeholder={t("common:forms.weaponSearch.search.placeholder")}
					aria-label={t("common:forms.weaponSearch.search.placeholder")}
					testId="weapon-search"
				/>
				{actions}
			</div>
			<div className={styles.module}>
				<button
					type="button"
					className={styles.header}
					onClick={onToggleCollapse}
					data-testid="weapon-grid-toggle"
				>
					<span className={styles.headerTitle}>
						{t("analyzer:comp.weaponSelector")}
					</span>
					<span className={styles.collapseIcon}>{isCollapsed ? "+" : "-"}</span>
				</button>
				{!isCollapsed ? (
					<div className={styles.content}>
						<div className="stack sm my-2">
							<Label>{t("analyzer:comp.groupBy")}</Label>
							<div className={styles.groupByRow}>
								<div
									className={styles.categorizationToggle}
									data-testid="categorization-toggle"
								>
									<label className="stack horizontal sm items-center">
										<input
											type="radio"
											name="categorization"
											value="category"
											checked={categorization === "category"}
											onChange={() => onCategorizationChange("category")}
											data-testid="categorization-category"
										/>
										<span>{t("analyzer:comp.groupBy.category")}</span>
									</label>
									<label className="stack horizontal sm items-center">
										<input
											type="radio"
											name="categorization"
											value="sub"
											checked={categorization === "sub"}
											onChange={() => onCategorizationChange("sub")}
											data-testid="categorization-sub"
										/>
										<span>{t("analyzer:comp.groupBy.sub")}</span>
									</label>
									<label className="stack horizontal sm items-center">
										<input
											type="radio"
											name="categorization"
											value="special"
											checked={categorization === "special"}
											onChange={() => onCategorizationChange("special")}
											data-testid="categorization-special"
										/>
										<span>{t("analyzer:comp.groupBy.special")}</span>
									</label>
								</div>
								<SendouSwitch
									isSelected={hideAltSkins}
									isDisabled={hasAltSkinSelected}
									onChange={onHideAltSkinsChange}
									data-testid="hide-alt-skins-switch"
								>
									{t("analyzer:comp.hideAltSkins")}
								</SendouSwitch>
							</div>
						</div>

						{groupedWeapons.length === 0 ? (
							<EmptyState navItem="comp-analyzer">
								{t("common:noResults")}
							</EmptyState>
						) : null}
						<div className={styles.weaponGrid}>
							{groupedWeapons.map((group) => (
								<div key={group.key} className={styles.categorySection}>
									<div className={styles.categoryHeader}>
										<WeaponGroupIcon icon={group.icon} />
										<span className={styles.categoryName}>
											{group.name.startsWith("SUB_") ||
											group.name.startsWith("SPECIAL_")
												? t(`weapons:${group.name}` as "weapons:SUB_0")
												: group.name}
										</span>
									</div>
									<div className={styles.categoryWeapons}>
										{group.weaponIds.map((weaponId) => {
											const copyCount = selectedWeaponIds.filter(
												(id) => id === weaponId,
											).length;
											const { subWeaponId, specialWeaponId } =
												mainWeaponParams(weaponId);

											return (
												<div key={weaponId} className={styles.weaponCell}>
													<button
														type="button"
														className={`${styles.weaponButton} ${copyCount > 0 ? styles.weaponButtonSelected : ""}`}
														onClick={() => handleWeaponClick(weaponId)}
														disabled={isMaxSelected}
														title={t(`weapons:MAIN_${weaponId}`)}
														data-testid={`weapon-button-${weaponId}`}
													>
														<WeaponImage
															weaponSplId={weaponId}
															variant="build"
															size={WEAPON_ICON_SIZE}
															containerClassName={styles.weaponImageContainer}
															className={styles.weaponImage}
														/>
														{copyCount > 0 ? (
															<span className={styles.copyCount}>
																{copyCount}
															</span>
														) : null}
													</button>
													<span className={styles.loadout}>
														<SubWeaponImage
															subWeaponId={subWeaponId}
															size={LOADOUT_ICON_SIZE}
															testId={`weapon-sub-${weaponId}`}
														/>
														<SpecialWeaponImage
															specialWeaponId={specialWeaponId}
															size={LOADOUT_ICON_SIZE}
															testId={`weapon-special-${weaponId}`}
														/>
													</span>
												</div>
											);
										})}
									</div>
								</div>
							))}
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}

type WeaponGroupIconValue =
	| { kind: "category"; name: (typeof weaponCategories)[number]["name"] }
	| { kind: "sub"; id: SubWeaponId }
	| { kind: "special"; id: SpecialWeaponId };

interface WeaponGroup {
	key: string;
	name: string;
	icon: WeaponGroupIconValue;
	weaponIds: MainWeaponId[];
}

function WeaponGroupIcon({ icon }: { icon: WeaponGroupIconValue }) {
	switch (icon.kind) {
		case "category":
			return (
				<OutlinedImage path={weaponCategoryUrl(icon.name)} alt="" size={24} />
			);
		case "sub":
			return <SubWeaponImage subWeaponId={icon.id} size={24} />;
		case "special":
			return <SpecialWeaponImage specialWeaponId={icon.id} size={24} />;
	}
}

function groupWeaponsByType(categorization: CategorizationType): WeaponGroup[] {
	if (categorization === "category") {
		return weaponCategories.map((category) => ({
			key: category.name,
			name: category.name.toLowerCase(),
			icon: { kind: "category" as const, name: category.name },
			weaponIds: [...category.weaponIds] as MainWeaponId[],
		}));
	}

	if (categorization === "sub") {
		return subWeaponIds
			.map((subId) => {
				const weaponsWithSub = mainWeaponIds.filter((weaponId) => {
					const params = mainWeaponParams(weaponId);
					return params.subWeaponId === subId;
				});

				return {
					key: `sub-${subId}`,
					name: `SUB_${subId}`,
					icon: { kind: "sub" as const, id: subId as SubWeaponId },
					weaponIds: weaponsWithSub,
				};
			})
			.filter((group) => group.weaponIds.length > 0);
	}

	return specialWeaponIds
		.map((specialId) => {
			const weaponsWithSpecial = mainWeaponIds.filter((weaponId) => {
				const params = mainWeaponParams(weaponId);
				return params.specialWeaponId === specialId;
			});

			return {
				key: `special-${specialId}`,
				name: `SPECIAL_${specialId}`,
				icon: { kind: "special" as const, id: specialId as SpecialWeaponId },
				weaponIds: weaponsWithSpecial,
			};
		})
		.filter((group) => group.weaponIds.length > 0);
}
