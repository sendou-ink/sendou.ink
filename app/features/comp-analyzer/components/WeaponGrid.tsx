import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import {
	OutlinedImage,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { Input } from "~/components/Input";
import { SearchIcon } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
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
} from "~/modules/in-game-lists/weapon-ids";
import { weaponCategoryUrl } from "~/utils/urls";
import { MAX_WEAPONS } from "../comp-analyzer-constants";
import type { CategorizationType } from "../comp-analyzer-types";
import styles from "./WeaponGrid.module.css";

interface WeaponGridProps {
	selectedWeaponIds: MainWeaponId[];
	onWeaponClick: (weaponId: MainWeaponId) => void;
	categorization: CategorizationType;
	onCategorizationChange: (categorization: CategorizationType) => void;
	isCollapsed: boolean;
	onToggleCollapse: () => void;
	/** Shown in the top row, before the search */
	actions: JSX.Element;
}

export function WeaponGrid(props: WeaponGridProps) {
	const { t } = useTranslation(["weapons", "analyzer", "common"]);
	const [searchTerm, setSearchTerm] = createSignal("");
	const isMaxSelected = () => props.selectedWeaponIds.length >= MAX_WEAPONS;

	const handleSearchChange = (value: string) => {
		setSearchTerm(value);
		if (props.isCollapsed && value.trim()) {
			props.onToggleCollapse();
		}
	};

	const handleWeaponClick = (weaponId: MainWeaponId) => {
		props.onWeaponClick(weaponId);
		setSearchTerm("");
	};
	const groupedWeapons = createMemo(() => {
		const trimmedSearchTerm = searchTerm().trim();

		return groupWeaponsByType(props.categorization)
			.map((group) => ({
				...group,
				weaponIds: group.weaponIds.filter((weaponId) =>
					filterWeapon({
						weapon: { type: "MAIN", id: weaponId },
						weaponName: t(`weapons:MAIN_${weaponId}`),
						searchTerm: trimmedSearchTerm,
					}),
				),
			}))
			.filter((group) => group.weaponIds.length > 0);
	});

	return (
		<div class={styles.container} data-testid="weapon-grid">
			<div class={styles.toolbar}>
				<button
					type="button"
					class={styles.collapseToggle}
					onClick={() => props.onToggleCollapse()}
					data-testid="weapon-grid-toggle"
				>
					<span
						class={[
							styles.collapseArrow,
							{ [styles.collapseArrowCollapsed]: props.isCollapsed },
						]}
					>
						▼
					</span>
					<span>
						{props.isCollapsed
							? t("analyzer:comp.showWeaponGrid")
							: t("analyzer:comp.hideWeaponGrid")}
					</span>
				</button>
				<div class={styles.actions}>{props.actions}</div>
				<Input
					type="search"
					class={styles.search}
					icon={<SearchIcon />}
					value={searchTerm()}
					onChange={(e) => handleSearchChange(e.currentTarget.value)}
					placeholder={t("common:forms.weaponSearch.search.placeholder")}
					aria-label={t("common:forms.weaponSearch.search.placeholder")}
					testId="weapon-search"
				/>
			</div>

			{!props.isCollapsed ? (
				<>
					<div>
						<Label>{t("analyzer:comp.groupBy")}</Label>
						<div
							class={styles.categorizationToggle}
							data-testid="categorization-toggle"
						>
							<label class="stack horizontal sm items-center">
								<input
									type="radio"
									name="categorization"
									value="category"
									checked={props.categorization === "category"}
									onChange={() => props.onCategorizationChange("category")}
									data-testid="categorization-category"
								/>
								<span>{t("analyzer:comp.groupBy.category")}</span>
							</label>
							<label class="stack horizontal sm items-center">
								<input
									type="radio"
									name="categorization"
									value="sub"
									checked={props.categorization === "sub"}
									onChange={() => props.onCategorizationChange("sub")}
									data-testid="categorization-sub"
								/>
								<span>{t("analyzer:comp.groupBy.sub")}</span>
							</label>
							<label class="stack horizontal sm items-center">
								<input
									type="radio"
									name="categorization"
									value="special"
									checked={props.categorization === "special"}
									onChange={() => props.onCategorizationChange("special")}
									data-testid="categorization-special"
								/>
								<span>{t("analyzer:comp.groupBy.special")}</span>
							</label>
						</div>
					</div>

					<p class="text-sm text-lighter" data-testid="weapon-grid-hint">
						{isMaxSelected()
							? t("analyzer:comp.rosterFull", { max: MAX_WEAPONS })
							: t("analyzer:comp.pickUpTo", { max: MAX_WEAPONS })}
					</p>
					{groupedWeapons().length === 0 ? (
						<EmptyState navItem="comp-analyzer">
							{t("common:noResults")}
						</EmptyState>
					) : null}
					<div class={styles.weaponGrid}>
						<For each={groupedWeapons()} keyed={(group) => group.key}>
							{(group) => (
								<div class={styles.categorySection}>
									<div class={styles.categoryHeader}>
										<WeaponGroupIcon icon={group().icon} />
										<span class={styles.categoryName}>
											{group().name.startsWith("SUB_") ||
											group().name.startsWith("SPECIAL_")
												? t(`weapons:${group().name}` as "SUB_0")
												: group().name}
										</span>
									</div>
									<div class={styles.categoryWeapons}>
										<For each={group().weaponIds}>
											{(weaponId) => {
												const isSelected = () =>
													props.selectedWeaponIds.includes(weaponId);

												return (
													<button
														type="button"
														class={[
															styles.weaponButton,
															{ [styles.weaponButtonSelected]: isSelected() },
														]}
														onClick={() => handleWeaponClick(weaponId)}
														disabled={isMaxSelected()}
														title={t(`weapons:MAIN_${weaponId}`)}
														data-testid={`weapon-button-${weaponId}`}
													>
														<WeaponImage
															weaponSplId={weaponId}
															variant="badge"
															size={36}
														/>
													</button>
												);
											}}
										</For>
									</div>
								</div>
							)}
						</For>
					</div>
				</>
			) : null}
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

function WeaponGroupIcon(props: { icon: WeaponGroupIconValue }) {
	return <>{weaponGroupIcon(props.icon)}</>;
}

function weaponGroupIcon(icon: WeaponGroupIconValue) {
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
